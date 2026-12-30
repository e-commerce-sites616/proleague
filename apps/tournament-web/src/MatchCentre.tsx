import{useEffect,useState}from'react';
import'./match.css';
type R=Record<string,any>;
const FORMATIONS=['4-3-3','4-2-3-1','4-4-2','3-5-2','3-4-3','5-3-2','4-1-4-1','4-2-2-2','3-4-2-1','4-3-1-2','4-5-1','4-1-2-1-2','5-4-1','4-3-2-1'];
const sample={stats:{possession:[55,45],shots:[12,8],shotsOnTarget:[6,3],passes:[480,390],fouls:[9,11],corners:[5,4],yellowCards:[1,2],redCards:[0,0]},home:{formation:'4-3-3',players:[]},away:{formation:'4-2-3-1',players:[]},motm:{name:'',rating:8.5,note:'',stats:{goals:1,assists:1}}};
const blank={manager:'',stadium:'',style:'',recentForm:'',color:'#c4202e',formation:'4-3-3',squad:[]};
const STATS=['possession','shots','shotsOnTarget','passes','fouls','corners','yellowCards','redCards'];
const words=(k:string)=>k.replace(/([A-Z])/g,' $1').toLowerCase();
const paint=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?/g,(m,str,colon)=>`<span class="${str?colon?'jk':'js':'jn'}">${m}</span>`);
export function Side({t,color,away,motm}:{t:R,color:string,away?:boolean,motm?:string}){
 const lines=[1,...String(t.formation??'4-4-2').split('-').map(Number)];let n=0;
 return <>{lines.flatMap((count,i)=>Array.from({length:count},(_,j)=>{const k=n++,name=t.players?.[k]??'',depth=5+i*40/(lines.length-1),x=(j+1)*100/(count+1);
  return <span key={`${away}${k}`} className={name&&name===motm?'dot star':'dot'} style={{left:`${away?100-x:x}%`,top:`${away?depth:100-depth}%`}}><i style={{background:color}}>{k+1}</i>{name}</span>}))}</>;}
export default function MatchCentre({api,match,onClose}:{api:string,match:R,onClose:()=>void}){
 const token=localStorage.getItem('league-admin-token');
 const[docs,setDocs]=useState<R[]>([{},{},{}]),[target,setTarget]=useState(0),[text,setText]=useState(''),[msg,setMsg]=useState('');
 const keys=[`fixture:${match.id}`,`team:${match.home_team_id}`,`team:${match.away_team_id}`];
 const show=(i:number,all=docs)=>{setTarget(i);setText(JSON.stringify(Object.keys(all[i]).length?all[i]:i?blank:sample,null,2));setMsg('');};
 useEffect(()=>{Promise.all(keys.map(k=>fetch(`${api}/api/details/${k}`).then(r=>{if(!r.ok)throw 0;return r.json();}))).then(all=>{setDocs(all);show(0,all);}).catch(()=>setMsg('Couldn’t load match details. Close and try again.'));},[match.id]);
 const save=async(i:number,data:R)=>{try{const r=await fetch(`${api}/api/admin/details/${keys[i]}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok){setMsg((await r.json().catch(()=>({}))).error??'Could not save');return;}setDocs(d=>d.map((x,j)=>j===i?data:x));if(i===target)setText(JSON.stringify(data,null,2));setMsg('Saved');}catch{setMsg('Could not reach the server');}};
 const apply=(write:boolean)=>{try{const data=JSON.parse(text);setText(JSON.stringify(data,null,2));if(write)void save(target,data);else setMsg('Valid JSON');}catch(e:any){const at=/position (\d+)/.exec(e.message);setMsg(`Invalid JSON${at?` on line ${text.slice(0,+at[1]).split('\n').length}`:''}: ${e.message}`);}};
 const[m,h,a]=docs,home:R={...h,...m.home},away:R={...a,...m.away},names=[...(home.players??[]),...(away.players??[])].filter(Boolean);
 const hc=home.color??'#c4202e',ac=away.color??'#1c4f9c';
 const formation=(side:'home'|'away',value:string)=>void save(0,{...m,[side]:{...m[side],formation:value}});
 return <div className="mc-back" onClick={onClose}><div className="mc" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><button onClick={onClose}>Close</button>
  <h2 className="score"><span style={{borderColor:hc}}>{match.home_team}</span><b>{match.status==='completed'||match.status==='live'?`${match.home_goals}–${match.away_goals}`:'v'}</b><span style={{borderColor:ac}}>{match.away_team}</span></h2>
  {m.motm?.name&&<div className="motm"><small>★ Man of the Match</small><b>{m.motm.name}</b>{m.motm.rating!=null&&<strong>{m.motm.rating}</strong>}<span>{m.motm.note}</span><ul>{Object.entries<any>(m.motm.stats??{}).map(([k,v])=><li key={k}><b>{String(v)}</b> {words(k)}</li>)}</ul></div>}
  {m.stats?Object.entries<any>(m.stats).map(([k,v])=>{const[x,y]=Array.isArray(v)?v:[0,0],p=x+y?x/(x+y)*100:50;return <div className="bar" key={k}><p><b>{x}</b><span>{words(k)}</span><b>{y}</b></p><div style={{background:x+y?ac:'#334'}}><i style={{width:`${p}%`,background:hc}}/></div></div>}):<p>No match stats yet.</p>}
  <div className="field"><Side t={home} color={hc} motm={m.motm?.name}/><Side t={away} color={ac} motm={m.motm?.name} away/></div>
  <div className="clubs">{([[match.home_team,home],[match.away_team,away]] as [string,R][]).map(([team,t],i)=><section key={i}><h4>{team} <small>{t.formation??'4-4-2'}</small></h4>{['manager','stadium','style','recentForm'].map(k=>t[k]?<p key={k}>{words(k)}: <b>{String(t[k])}</b></p>:null)}{t.squad?.length>0&&<p>Key squad: {t.squad.join(', ')}</p>}</section>)}</div>
  {token&&<details><summary>Admin: match stats, lineups, Man of the Match and JSON</summary>
   <form className="statform" key={JSON.stringify(m.stats??{})} onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget),stats:R={...m.stats};for(const k of STATS){const x=data.get('h'+k),y=data.get('a'+k);if(x!==''||y!=='')stats[k]=[Number(x),Number(y)];else delete stats[k];}void save(0,{...m,stats});}}><b>Home</b><span/><b>Away</b>{STATS.map(k=>[<input key={'h'+k} name={'h'+k} type="number" min="0" aria-label={`Home ${words(k)}`} defaultValue={m.stats?.[k]?.[0]??''}/>,<span key={k}>{words(k)}</span>,<input key={'a'+k} name={'a'+k} type="number" min="0" aria-label={`Away ${words(k)}`} defaultValue={m.stats?.[k]?.[1]??''}/>])}<button>Save match stats</button></form>
   {(['home','away'] as const).map(s=><label key={s}>{s} formation<select value={(s==='home'?home:away).formation??'4-4-2'} onChange={e=>formation(s,e.target.value)}>{[...new Set([...FORMATIONS,(s==='home'?home:away).formation??'4-4-2'])].map(f=><option key={f}>{f}</option>)}</select></label>)}
   <label>Man of the Match<select value={m.motm?.name??''} onChange={e=>{const data={...m};if(e.target.value)data.motm=e.target.value===m.motm?.name?m.motm:{name:e.target.value};else delete data.motm;void save(0,data);}}><option value="">None</option>{[...new Set([...names,m.motm?.name].filter(Boolean))].map(n=><option key={n}>{n}</option>)}</select></label>{!names.length&&<p>Add player names to home.players and away.players first.</p>}
   <label>Edit<select value={target} onChange={e=>show(+e.target.value)}><option value={0}>This match</option><option value={1}>{match.home_team} club profile</option><option value={2}>{match.away_team} club profile</option></select></label>
   <div className="code"><pre aria-hidden="true" dangerouslySetInnerHTML={{__html:paint(text)+'\n'}}/><textarea aria-label="JSON" spellCheck={false} wrap="off" value={text} onChange={e=>setText(e.target.value)} onScroll={e=>{const p=e.currentTarget.previousElementSibling!;p.scrollTop=e.currentTarget.scrollTop;p.scrollLeft=e.currentTarget.scrollLeft;}}/></div>
   <button onClick={()=>apply(false)}>Check and tidy</button><button onClick={()=>apply(true)}>Apply</button></details>}
  {msg&&<p role="status">{msg}</p>}</div></div>;
}
