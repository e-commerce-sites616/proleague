import{useEffect,useState,type ReactNode}from'react';
import{Side}from'./MatchCentre';
import'./club.css';
type R=Record<string,any>;
export default function ClubProfile({api,team,row,rank,players,crest,onClose}:{api:string,team:R,row?:R,rank:number,players:R[],crest:ReactNode,onClose:()=>void}){
 const[d,setD]=useState<R>({});
 useEffect(()=>{setD({});let live=true;fetch(`${api}/api/details/team:${team.id}`).then(r=>r.ok?r.json():{}).then(x=>{if(live)setD(x);}).catch(()=>{});return()=>{live=false;};},[team.id]);
 const squad:R[]=team.squad??players.filter(p=>p.team_id===team.id),color=d.color??team.primary_color??'#1c4f9c';
 const results:R[]=(team.recent_results??[]).map((f:R)=>{const home=f.home_team_id===team.id,g=home?f.home_goals:f.away_goals,a=home?f.away_goals:f.home_goals;return{...f,r:g>a?'W':g<a?'L':'D',g,a,home,vs:home?f.away_team:f.home_team};});
 const lineup=d.players?.length?d.players:squad.slice(0,11).map(p=>p.name);
 const top=[...squad].sort((a,b)=>(b.goal_assists??0)-(a.goal_assists??0))[0];
 return <div className="modal-backdrop" onClick={onClose}><section className="club" role="dialog" aria-modal="true" style={{'--club':color} as React.CSSProperties} onClick={e=>e.stopPropagation()}>
  <header><button onClick={onClose} aria-label="Close">×</button>{crest}<h2>{team.name}</h2><p>{team.bio||'A proud member of the FC Pro League.'}</p><div className="club-form">{results.slice(0,5).reverse().map((x,i)=><i key={i} className={x.r} title={`${x.g}–${x.a} v ${x.vs}`}>{x.r}</i>)}</div></header>
  {row&&<div className="tiles">{[['Position',row.mp?`#${rank}`:'–'],['Points',row.pts],['Won',row.w],['Drawn',row.d],['Lost',row.l],['Goal difference',row.gd>0?`+${row.gd}`:row.gd]].map(([k,v])=><div key={k}><b>{v}</b><span>{k}</span></div>)}</div>}
  <dl>{[['Manager',d.manager],['Stadium',d.stadium],['Tactical style',d.style],['Top contributor',top?.goal_assists?`${top.name} (${top.goals}G ${top.assists}A)`:''],['Key players',d.squad?.join(', ')]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'Not set'}</dd></div>)}</dl>
  {lineup.length>0&&<><h3>Line-up <small>{d.formation??'4-4-2'}</small></h3><div className="field"><Side t={{formation:d.formation,players:lineup}} color={color}/></div></>}
  <h3>Squad ({squad.length})</h3><div className="cards">{squad.map(p=><article key={p.id}><b>{p.shirt_number??'–'}</b><div><strong>{p.name}</strong><span>{p.position??'Player'}</span><small>{p.goals??0} goals, {p.assists??0} assists, {p.appearances??0} apps</small></div></article>)}</div>
  <h3>Recent results</h3>{results.length?results.map(x=><p className="res" key={x.id}><i className={x.r}>{x.r}</i><span>{x.home?'Home':'Away'} v {x.vs}</span><b>{x.g}–{x.a}</b></p>):<p>No matches played yet.</p>}
 </section></div>;
}
