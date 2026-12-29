insert into players (name, club) values
('ALEXANDER','Dortmund'),('ANDONI','Inter Miami'),('ARCHITECT','PSG'),('ASTEY','QPR'),
('AYINDE','Arsenal'),('BENJJ','Bayern Munich'),('DESTINY','Napoli'),('FURAAT','Liverpool'),
('HACK','Real Madrid'),('NOTE','Barca'),('JABARI','Sporting CP'),('P','Man City'),
('SAMESTOBOY','Man U'),('TOBI','A. Villa'),('YXNGCREED',null),('ROCALLY','FC Metz');

insert into matches (a, b, play_by)
select p.id, q.id, date '2026-12-26' from players p join players q on q.id = p.id + 1
where p.id % 2 = 1 order by p.id;

select recalc();
