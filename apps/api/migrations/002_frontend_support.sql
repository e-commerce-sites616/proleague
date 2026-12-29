alter table accounts add column if not exists access_token_hash char(64) unique;
create index if not exists news_posts_published_idx on news_posts(pinned desc,published_at desc);
create index if not exists player_stats_player_idx on player_match_stats(player_id,fixture_id);
