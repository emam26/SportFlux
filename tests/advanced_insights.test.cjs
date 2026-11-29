const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("src/sports_tracker/web/app.js","utf8");
const calculations=source.split("// BEGIN ADVANCED INSIGHTS CALCULATIONS")[1].split("// END ADVANCED INSIGHTS CALCULATIONS")[0];
const context=vm.createContext({});
vm.runInContext(calculations,context);
const run=(matches,teams,changes,details,summary)=>JSON.parse(JSON.stringify(context.buildAdvancedInsights(matches,teams,changes,details,summary)));
const matches=[
 {match_id:1,matchday_number:1,home_team:"Alpha",away_team:"Beta",is_finished:true,home_score:2,away_score:1},
 {match_id:2,matchday_number:2,home_team:"Beta",away_team:"Alpha",is_finished:true,home_score:0,away_score:0},
 {match_id:3,matchday_number:3,home_team:"Alpha",away_team:"Beta",is_finished:false,home_score:5,away_score:0},
 {match_id:4,matchday_number:4,home_team:"Beta",away_team:"Alpha",is_finished:true,home_score:null,away_score:null}
];
const teams=[{team_name:"Alpha",provider_team_id:11,played:2,points:4,goals_for:2,goals_against:1,home:{played:1,points:3},away:{played:1,points:1}},{team_name:"Beta",provider_team_id:12,played:2,points:1,goals_for:1,goals_against:2,home:{played:1,points:1},away:{played:1,points:0}},{team_name:"Gamma",provider_team_id:13,played:0,points:0,goals_for:0,goals_against:0,home:{played:0,points:0},away:{played:0,points:0}}];
const changes=[{match_change_id:21,match_id:1,observed_at_utc:"2026-09-01T23:00:00-02:00",field_name:"match.kickoff_utc"},{match_change_id:22,match_id:2,observed_at_utc:"2026-09-02T03:00:00Z",field_name:"result.home_score"}];
const details={1:{goals:[{minute:15},{minute:16},{minute:91},{minute:null}]},2:{goals:[]},3:{goals:[{minute:50}]}};
const summary={fixtures_total:4,completed_matches_with_valid_final_score:2,full_time_goals:3};
test("completed scoreline analysis excludes live and missing finals",()=>{
 const a=run(matches,teams,changes,details,summary);
 assert.equal(a.completed,2);assert.equal(a.totalGoals,3);
 assert.deepEqual(a.scoreCounts,[1,0,0,1,0,0,0,0]);assert.equal(a.bothScored,1);assert.equal(a.goalless,1);assert.equal(a.threePlus,1);
 assert.deepEqual(a.days.map(d=>[d.valid,d.home,d.draw,d.away]),[[1,1,0,0],[1,0,1,0],[0,0,0,0],[0,0,0,0]]);
 assert.deepEqual(a.teamForm[0].results,[["W"],["D"],["—"],["?"]]);
 assert.deepEqual(a.teamForm[1].results,[["L"],["D"],["—"],["?"]]);
});
test("rate denominators, event minute buckets and UTC observation dates are explicit",()=>{
 const a=run(matches,teams,changes,details,summary);
 assert.equal(a.teamRates.length,2);assert.equal(a.teamRates[0].scored,1);assert.equal(a.teamRates[0].conceded,.5);
 assert.equal(a.teamRates[0].home,3);assert.equal(a.teamRates[0].away,1);
 assert.deepEqual(a.goalTiming.buckets,[1,1,0,0,0,0,1]);assert.equal(a.goalTiming.unknown,1);assert.equal(a.goalTiming.total,4);
 assert.deepEqual(a.changeDates,[["2026-09-02",2]]);assert.equal(a.changeCount,2);
});
test("reject duplicate records and mismatched totals; no fake empty rates",()=>{
 assert.throws(()=>run([...matches,matches[0]],teams,changes,details,summary));
 assert.throws(()=>run(matches,teams,changes,details,{...summary,full_time_goals:99}));
 assert.throws(()=>run(matches,teams,[...changes,changes[0]],details,summary));
 const a=run([],[],null,null,{fixtures_total:0,completed_matches_with_valid_final_score:0,full_time_goals:0});
 assert.equal(a.completed,0);assert.equal(a.goalTiming,null);assert.equal(a.changeCount,null);assert.deepEqual(a.teamRates,[]);
});
test("new UI target exists in the real markup and is populated by the existing insight loader",()=>{
 const html=fs.readFileSync("src/sports_tracker/web/index.html","utf8");
 assert.match(html,/id="insight-advanced"/);assert.match(source,/insightAdvanced: document\.querySelector\("#insight-advanced"\)/);
 assert.match(source,/await loadAdvancedInsights\(parameters, requestId\)/);
 assert.match(html,/src="\/assets\/app\.js\?v=[A-Za-z0-9._-]+"/);assert.match(html,/href="\/assets\/styles\.css\?v=[A-Za-z0-9._-]+"/);
});

test("scheduled freshness checks refresh standard and advanced Insights from each new publication",async()=>{
 const publishedAt="2026-11-29T17:07:00Z";
 const newMatches=matches.map(m=>m.match_id===1?{...m,home_score:3}:m);
 const newTeams=teams.map(t=>t.provider_team_id===11?{...t,goals_for:3}:t.provider_team_id===12?{...t,goals_against:3}:t);
 const newSummary={...summary,full_time_goals:4,latest_successful_sync_at_utc:publishedAt};
 const next={revision:"new",synchronizedAt:publishedAt,competitions:[{competition_season_id:1}],scope:{matches:newMatches,changes,summary:{detected_changes:changes.length},insights:{summary:newSummary,teams:newTeams,matchdays:[]}},matchDetails:details};
 const displayed=[],advanced=[],timestamps=[],polls=[];
 const nothing=()=>{};
 const env={
  pagesDataUrl:"./data/dashboard.json",publishedData:{revision:"old"},
  state:{freshnessRevision:"old",freshnessInitialized:true,freshnessPollTimer:null,insightsRequestId:0},
  FRESHNESS_POLL_INTERVAL_MS:60000,FRESHNESS_MAX_RETRY_DELAY_MS:300000,
  document:{hidden:false},window:{setTimeout:(_fn,delay)=>{polls.push(delay);return polls.length;}},clearTimeout:nothing,
  fetchPublishedData:async()=>next,selectedCompetitionId:()=>1,apiPath:path=>path,
  request:async path=>{
   if(path==="/api/freshness")return {revision:env.publishedData.revision,latest_successful_sync_at_utc:env.publishedData.synchronizedAt};
   const insight=path.split("/").pop();
   if(!Object.hasOwn(env.publishedData.scope.insights,insight))throw new Error("Unexpected request");
   return env.publishedData.scope.insights[insight];
  },
  ui:{insightsStatus:{hidden:false},insightAdvanced:{replaceChildren:nothing}},
  element:nothing,setStatus:(node,message)=>{node.textContent=message;},
  clearAppAlert:nothing,showAppAlert:message=>{throw new Error(message);},
  loadCompetitions:async()=>true,loadMatchdays:nothing,loadServiceStatus:nothing,
  loadOverview:nothing,loadUpcomingFixtures:nothing,loadFixtures:nothing,loadChanges:nothing,
  updateLastUpdatedTimestamp:timestamp=>timestamps.push(timestamp),renderFreshnessCheck:nothing,
  renderInsightSummary:value=>displayed.push(value),renderInsightResultBars:nothing,
  renderInsightGoalTrend:nothing,renderInsightTeams:nothing,renderAdvancedInsights:value=>advanced.push(value),
  renderListState:(_node,title)=>{throw new Error(title);}
 };
 const ctx=vm.createContext(env);
 function block(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,"Refresh implementation anchors missing");
  return source.slice(a,b);
 }
 vm.runInContext(calculations+block("async function loadAdvancedInsights(","function fixtureKickoffText(")+block("async function refreshDashboard(","function clearFilters("),ctx);
 await ctx.loadFreshness();
 assert.equal(displayed.length,1);assert.equal(displayed[0].full_time_goals,4);
 assert.equal(displayed[0].latest_successful_sync_at_utc,publishedAt);
 assert.equal(advanced.length,1);assert.equal(advanced[0].totalGoals,4);
 assert.equal(timestamps[0],publishedAt);assert.equal(env.state.freshnessRevision,"new");
 assert.equal(env.ui.insightsStatus.hidden,true);assert.equal(env.ui.insightsStatus.textContent,"");
 assert.equal(polls[0],60000);
 await ctx.loadFreshness();
 assert.equal(displayed.length,1);assert.equal(advanced.length,1);
});
test("Insights header contains only the last-update label on success",()=>{
 const html=fs.readFileSync("src/sports_tracker/web/index.html","utf8");
 assert.match(html,/id="insights-source"[^>]*>Last updated: waiting</);
 assert.match(html,/id="insights-status"[^>]* hidden>/);
 assert.doesNotMatch(source,/Insights updated from validated completed results|Local fixture data \/ Last updated/);
 assert.match(source,/Last updated: \$\{formatDate\(summary\.latest_successful_sync_at_utc/);
});
