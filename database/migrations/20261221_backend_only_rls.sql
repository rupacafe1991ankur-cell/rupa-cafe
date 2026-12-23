-- Apply after both web apps use the backend-only service client.
set local lock_timeout = '5s';
alter table public.users enable row level security;
alter table public.memberships enable row level security;
alter table public.orders enable row level security;
alter table public.points enable row level security;
alter table public.notifications enable row level security;
alter table public.favorites enable row level security;
alter table public.menu enable row level security;
alter table public.site_settings enable row level security;
alter table public.coupons enable row level security;
alter table public.hero_slides enable row level security;
alter table public.reviews enable row level security;
-- No browser client needs direct table access. New rows are written by the API.
revoke all privileges on table public.users, public.memberships, public.orders,
  public.points, public.notifications, public.favorites, public.menu, public.site_settings,
  public.coupons, public.hero_slides, public.reviews from public, anon, authenticated;
revoke all privileges on sequence public.users_id_seq, public.memberships_id_seq,
  public.hero_slides_id_seq, public.favorites_id_seq from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
