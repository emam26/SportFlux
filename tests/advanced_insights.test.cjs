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
