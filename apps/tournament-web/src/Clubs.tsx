import{useState,type ReactNode}from'react';
type R=Record<string,any>;
export default function Clubs({teams,standings,players,form,crest,open}:{teams:R[],standings:R[],players:R[],form:(id:string)=>R[],crest:(t:R)=>ReactNode,open:(t:R)=>void}){
 const[q,setQ]=useState(''),[sort,setSort]=useState('rank');
 const table=[...standings].sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf||a.name.localeCompare(b.name));
 const list=teams.map(t=>{const i=table.findIndex(r=>r.id===t.id);return{t,row:table[i],rank:i+1};}).filter(x=>x.t.name.toLowerCase().includes(q.toLowerCase())).sort((a,b)=>sort==='name'?a.t.name.localeCompare(b.t.name):a.rank-b.rank);
 return <div className="clubs-page"><header><h1>Clubs</h1><span>{teams.length} in the league</span></header>
  <div className="clubs-tools"><input type="search" aria-label="Search clubs" placeholder="Search clubs" value={q} onChange={e=>setQ(e.target.value)}/><select aria-label="Sort clubs" value={sort} onChange={e=>setSort(e.target.value)}><option value="rank">By table position</option><option value="name">A to Z</option></select></div>
  <div className="clubs-grid">{list.map(({t,row,rank})=>{const n=players.filter(p=>p.team_id===t.id).length;return <button key={t.id} style={{'--team':t.primary_color} as React.CSSProperties} onClick={()=>open(t)}>
   {row?.mp>0&&<em>#{rank}</em>}{crest(t)}<b>{t.name}</b><span>{row?.pts??0} pts{n?`, ${n} players`:''}</span>
   <div>{form(t.id).map((x,i)=><i key={i} className={x.result}>{x.result}</i>)}</div></button>})}</div>
  {!list.length&&<p>No club matches that search.</p>}</div>;
}
