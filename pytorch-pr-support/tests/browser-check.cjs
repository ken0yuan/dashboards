const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const base=process.env.DASHBOARD_TEST_URL || 'http://127.0.0.1:8874/';
const index=JSON.parse(fs.readFileSync(path.join(root,'data.js'),'utf8').slice('window.DASHBOARD_DATA='.length).trim().replace(/;$/,''));
const target=210559;
function detail(number){
  const brief=index.records.find(r=>r.pr_number===number);
  const raw=fs.readFileSync(path.join(root,index.detail_chunks[brief.detail_chunk].url),'utf8');
  const start=raw.indexOf(']=',raw.indexOf('window.DASHBOARD_DETAIL_CHUNKS['))+2;
  return JSON.parse(raw.slice(start).trim().replace(/;$/,'')).find(r=>r.pr_number===number);
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(r.url()));
  await page.goto(base,{waitUntil:'networkidle'});
  assert.equal((await page.locator('#sidebarPrCount').innerText()).replace(/,/g,''),String(index.records.length));
  assert.equal(requests.filter(u=>u.includes('/details/')).length,0,'homepage must not load heavy details');
  await page.screenshot({path:path.join(root,'split-overview.png')});
  await page.locator('[data-view="all"]').first().click();
  await page.locator('#searchInput').fill(String(target));
  await page.locator(`tr[data-pr="${target}"]`).click();
  const expected=detail(target);
  await page.locator('#drawerContent .test-section').waitFor();
  assert.equal(await page.locator('#drawerContent .drawer-title').innerText(),expected.title);
  assert.equal(await page.locator('#drawerContent .test-case').count(),expected.ci_analysis?.cases?.length || 0);
  assert.equal(await page.locator('#drawerContent .test-results tbody tr').count(),expected.ci_test_comparisons?.length || expected.ci_test_items?.length || 0);
  await page.screenshot({path:path.join(root,'split-detail.png')});
  const loaded=requests.filter(u=>u.includes('/details/')).length;
  await page.locator('#closeDrawer').click();
  await page.locator(`tr[data-pr="${target}"]`).click();
  await page.locator('#drawerContent .test-section').waitFor();
  assert.equal(requests.filter(u=>u.includes('/details/')).length,loaded,'repeat click must use cache');
  await page.locator('#closeDrawer').click();
  // Filter counts still cover the complete global index.
  await page.locator('#searchInput').fill('');
  const version=index.records.find(r=>r.version).version;
  await page.locator('#versionFilter').selectOption(version);
  const expectedCount=index.records.filter(r=>r.version===version).length;
  assert.equal((await page.locator('#sidebarPrCount').innerText()).replace(/,/g,''),String(expectedCount));
  await page.locator('#resetFilters').click();
  await page.locator('#nextPage').click();
  assert.match(await page.locator('#pageInfo').innerText(),/^2\s*\//);
  await page.locator('#prevPage').click();
  // Failed detail requests show a retry state and can recover.
  const retry=index.records.find(r=>r.detail_chunk!==index.records.find(r=>r.pr_number===target).detail_chunk).pr_number;
  await page.route('**/details/**',route=>route.abort());
  await page.locator('#searchInput').fill(String(retry));
  await page.locator(`tr[data-pr="${retry}"]`).click();
  await page.locator('#retryDetail').waitFor();
  assert.match(await page.locator('#drawerContent').innerText(),/无法加载完整分析/);
  await page.unroute('**/details/**');
  await page.locator('#retryDetail').click();
  await page.locator('#drawerContent .test-section').waitFor();
  assert.equal(await page.locator('#drawerContent .drawer-title').innerText(),detail(retry).title);
  await page.locator('#closeDrawer').click();
  // A late detail response must not reopen or replace a closed drawer.
  const race=index.records.find(r=>![index.records.find(r=>r.pr_number===target).detail_chunk,index.records.find(r=>r.pr_number===retry).detail_chunk].includes(r.detail_chunk)).pr_number;
  await page.route('**/details/**',async route=>{await new Promise(r=>setTimeout(r,600));await route.continue();});
  await page.locator('#searchInput').fill(String(race));
  await page.locator(`tr[data-pr="${race}"]`).click();
  await page.locator('#closeDrawer').click();
  await page.waitForTimeout(1000);
  assert.equal(await page.locator('#detailDrawer').getAttribute('aria-hidden'),'true');
  assert.equal(errors.length,0,errors.join('\n'));
  await page.unroute('**/details/**');
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:path.join(root,'split-mobile.png')});
  // Preserve the documented ability to open index.html directly from disk.
  const local=await browser.newPage();
  await local.goto(pathToFileURL(path.join(root,'index.html')).href,{waitUntil:'load'});
  await local.locator('[data-view="all"]').first().click();
  await local.locator('#searchInput').fill(String(target));
  await local.locator(`tr[data-pr="${target}"]`).click();
  await local.locator('#drawerContent .test-section').waitFor();
  assert.equal(await local.locator('#drawerContent .test-case').count(),expected.ci_analysis?.cases?.length || 0);
  console.log(JSON.stringify({passed:true,records:index.records.length,largestPR:target,cases:expected.ci_analysis?.cases?.length || 0,checks:['lazy-loading','full-case-rendering','cache','version-filter','pagination','network-retry','closed-drawer-race','mobile','file-preview']}));
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
