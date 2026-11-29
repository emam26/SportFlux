const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {pathToFileURL}=require("node:url");
const root="src/sports_tracker/web/";
const html=fs.readFileSync(root+"index.html","utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,"").replace(/<link rel="stylesheet"[^>]*>/g,"");
const css=fs.readFileSync(root+"styles.css","utf8");
const source=fs.readFileSync(root+"app.js","utf8");
const marker="initialize().catch(() => {";
assert.ok(source.includes(marker),"Missing component smoke-test initialization anchor");
const componentSource=source.slice(0,source.lastIndexOf(marker));
test("new Insights components render in the actual dashboard markup on desktop and mobile",async()=>{
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
 const browser=await chromium.launch({headless:true});
 try{
  for(const viewport of [{width:1360,height:900},{width:390,height:844}]){
   const page=await browser.newPage({viewport});
   const errors=[];page.on("pageerror",err=>errors.push(err.message));
   try{
    await page.setContent(html);await page.addStyleTag({content:css});await page.addScriptTag({content:componentSource});
    await page.evaluate(()=>{
      const matches=[{match_id:1,matchday_number:1,home_team:"Alpha",away_team:"Beta",is_finished:true,home_score:2,away_score:1},{match_id:2,matchday_number:2,home_team:"Beta",away_team:"Alpha",is_finished:false,home_score:null,away_score:null}];
      const teams=[{team_name:"Alpha",provider_team_id:1,played:1,points:3,goals_for:2,goals_against:1,home:{played:1,points:3},away:{played:0,points:0}},{team_name:"Beta",provider_team_id:2,played:1,points:0,goals_for:1,goals_against:2,home:{played:0,points:0},away:{played:1,points:0}}];
      const changes=[{match_change_id:1,match_id:1,observed_at_utc:"2026-09-01T12:00:00Z",field_name:"match.kickoff"}];
      const data=buildAdvancedInsights(matches,teams,changes,{1:{goals:[{minute:10},{minute:25},{minute:90}]}},{fixtures_total:2,completed_matches_with_valid_final_score:1,full_time_goals:3});
      const section=document.getElementById("insights");section.hidden=false;section.style.display="block";renderAdvancedInsights(data);
    });
    assert.equal(await page.locator("#insight-advanced article").count(),7);
    assert.equal(await page.locator("#insight-advanced circle").count(),2);
    assert.equal(await page.locator(".advanced-form tbody tr").count(),2);
    assert.match(await page.locator("#insight-advanced").innerText(),/3 recorded goal events/);
    assert.match(await page.locator("#insight-advanced").innerText(),/1 field-level changes/);
    assert.deepEqual(errors,[]);
    const bounded=await page.locator("#insight-advanced").evaluate(el=>Array.from(el.querySelectorAll(".advanced-panel")).every(p=>p.getBoundingClientRect().width<=el.getBoundingClientRect().width+1));assert.ok(bounded);
    await page.evaluate(()=>renderAdvancedInsights(buildAdvancedInsights([],[],null,null,{fixtures_total:0,completed_matches_with_valid_final_score:0,full_time_goals:0})));
    assert.match(await page.locator("#insight-advanced").innerText(),/No teams have valid final scores/);
    assert.deepEqual(errors,[]);
   }finally{await page.close();}
  }
 }finally{await browser.close();}
});
