import{useEffect,useState}from'react';
import'./match.css';
type R=Record<string,any>;
const words=(k:string)=>k==='passes'?'pass accuracy':k.replace(/([A-Z])/g,' $1').toLowerCase();
export function Side({t,color,away,motm}:{t:R,color:string,away?:boolean,motm?:string}){
 const lines=[1,...String(t.formation??'4-4-2').split('-').map(Number)];let n=0;
 return <>{lines.flatMap((count,i)=>Array.from({length:count},(_,j)=>{const k=n++,name=t.players?.[k]??'',depth=5+i*40/(lines.length-1),x=(j+1)*100/(count+1);return <span key={`${away}${k}`} className={name&&name===motm?'dot star':'dot'} style={{left:`${away?100-x:x}%`,top:`${away?depth:100-depth}%`}}><i style={{background:color}}>{k+1}</i>{name}</span>}))}</>;
}
export default function MatchCentre({api,match,onClose}:{api:string,match:R,onClose:()=>void}){
 const[docs,setDocs]=useState<R[]>([{},{},{}]),[msg,setMsg]=useState('');
 useEffect(()=>{let active=true;const keys=[`fixture:${match.id}`,`team:${match.home_team_id}`,`team:${match.away_team_id}`];Promise.all(keys.map(k=>fetch(`${api}/api/details/${k}`).then(r=>{if(!r.ok)throw new Error();return r.json()}))).then(all=>{if(active){setDocs(all);setMsg('')}}).catch(()=>{if(active)setMsg('Match details are temporarily unavailable.')});return()=>{active=false};},[api,match.id,match.home_team_id,match.away_team_id]);
 const[m,h,a]=docs,home:R={...h,...m.home},away:R={...a,...m.away},hc=home.color??'#c4202e',ac=away.color??'#1c4f9c';
 return <div className="mc-back" onClick={onClose}><div className="mc" role="dialog" aria-modal="true" aria-label={`${match.home_team} v ${match.away_team} match details`} onClick={e=>e.stopPropagation()}><button onClick={onClose}>Close</button>
  <h2 className="score"><span style={{borderColor:hc}}>{match.home_team}</span><b>{match.status==='completed'||match.status==='live'?`${match.home_goals}–${match.away_goals}`:'v'}</b><span style={{borderColor:ac}}>{match.away_team}</span></h2>
  {m.motm?.name&&<div className="motm"><small>★ Man of the Match</small><b>{m.motm.name}</b>{m.motm.rating!=null&&<strong>{m.motm.rating}</strong>}<span>{m.motm.note}</span><ul>{Object.entries<any>(m.motm.stats??{}).map(([k,v])=><li key={k}><b>{String(v)}</b> {words(k)}</li>)}</ul></div>}
  {m.stats&&Object.keys(m.stats).length?Object.entries<any>(m.stats).map(([k,v])=>{const[x,y]=Array.isArray(v)?v:[0,0],p=x+y?x/(x+y)*100:50,percent=k==='possession'||k==='passes';return <div className="bar" key={k}><p><b>{x}{percent?'%':''}</b><span>{words(k)}</span><b>{y}{percent?'%':''}</b></p><div style={{background:ac}}><i style={{width:`${p}%`,background:hc}}/></div></div>}):<p className="mc-empty">Match stats will appear here after they’re entered by an administrator.</p>}
  <div className="field"><Side t={home} color={hc} motm={m.motm?.name}/><Side t={away} color={ac} motm={m.motm?.name} away/></div>
  <div className="clubs">{([[match.home_team,home],[match.away_team,away]] as [string,R][]).map(([team,t],i)=><section key={i}><h4>{team} <small>{t.formation??'4-4-2'}</small></h4>{['manager','stadium','style','recentForm'].map(k=>t[k]?<p key={k}>{words(k)}: <b>{String(t[k])}</b></p>:null)}{t.squad?.length>0&&<p>Key squad: {t.squad.join(', ')}</p>}</section>)}</div>
  {msg&&<p role="status">{msg}</p>}</div></div>;
}
