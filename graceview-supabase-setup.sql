-- =====================================================================
--  Graceview Christian Pre-School : database setup
--  Paste this whole file into Supabase > SQL Editor > New query > Run.
--  Safe to run more than once (it will not duplicate your content).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- tables ----------

create table if not exists public.site_settings (
  key         text primary key,
  value       text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.gallery_items (
  id          uuid primary key default gen_random_uuid(),
  media_type  text not null default 'image' check (media_type in ('image','video')),
  url         text not null,
  path        text,                       -- storage path (null for the original site photos)
  caption     text,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.fees (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  amount      text not null,
  cycle       text,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.faqs (
  id          uuid primary key default gen_random_uuid(),
  question    text not null,
  answer      text not null,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.team_members (
  id          uuid primary key default gen_random_uuid(),
  caption     text not null,
  alt         text,
  image_url   text not null,
  path        text,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.approach_items (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.stand_items (
  id          uuid primary key default gen_random_uuid(),
  text        text not null,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.enquiries (
  id          uuid primary key default gen_random_uuid(),
  parent      text not null,
  phone       text not null,
  child       text,
  message     text not null,
  contact_pref text,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists gallery_items_order_idx on public.gallery_items (sort_order);
create index if not exists enquiries_created_idx   on public.enquiries (created_at desc);

-- ---------- permissions ----------
-- Only the server (service_role) may use these tables. Browser roles get nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.site_settings, public.gallery_items, public.fees, public.faqs,
  public.team_members, public.approach_items, public.stand_items, public.enquiries
to service_role;

-- ---------- security ----------
-- Row Level Security is ON and there are no public policies, so nobody can
-- read or write these tables directly from a browser. All access goes through
-- the website's /api functions, which use the service role key stored in Vercel.

alter table public.site_settings  enable row level security;
alter table public.gallery_items  enable row level security;
alter table public.fees           enable row level security;
alter table public.faqs           enable row level security;
alter table public.team_members   enable row level security;
alter table public.approach_items enable row level security;
alter table public.stand_items    enable row level security;
alter table public.enquiries      enable row level security;

-- ---------- storage bucket for photos and videos ----------
-- Public bucket (so images and videos load on the website), 50 MB per file.
-- Uploads are only possible through the admin dashboard.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 52428800,
  array['image/jpeg','image/png','image/webp','image/gif','image/avif',
        'video/mp4','video/webm','video/quicktime']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 52428800,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------- starting content (copied from the current website) ----------

insert into public.site_settings (key, value) values
  ('hero_kicker', 'Graceview Christian Pre-School · Brakpan, Johannesburg'),
  ('hero_title_1', 'Little Beginnings.'),
  ('hero_title_2', 'Bright Futures.'),
  ('hero_lead', 'A caring place where young minds are nurtured, curiosity is encouraged, and every child is given room to grow.'),
  ('hero_motto', 'Educating, Nurturing Young Minds.'),
  ('hero_image', 'images/image1.jpeg'),
  ('about_title_1', 'A Place to Belong,'),
  ('about_title_2', 'Learn and Grow.'),
  ('about_p1', 'At Graceview Christian Pre-School, we believe every child deserves an environment where they feel welcomed, cared for and encouraged to learn. Inspired by our commitment to educating and nurturing young minds, we aim to make every learning experience meaningful, positive and memorable.'),
  ('about_p2', 'Graceview is a Christian pre-school and daycare at 111 Gardiner Street, Brakpan, Johannesburg, with classes for babies, Grade RR and Grade R, plus after care and Saturday care.'),
  ('about_quote', 'Every little mind deserves the opportunity to shine.'),
  ('about_owner', 'Joyce'),
  ('about_owner_role', 'Owner'),
  ('about_image', 'images/about.jpeg'),
  ('approach_title_1', 'Four Ideas That'),
  ('approach_title_2', 'Guide Our Days.'),
  ('team_title_1', 'Meet Our'),
  ('team_title_2', 'Teachers.'),
  ('team_intro', 'Caring, dedicated teachers who help every little one feel welcome, safe and ready to learn.'),
  ('event_visible', 'true'),
  ('event_kicker', 'What''s Happening'),
  ('event_title_1', 'Ice Cream & Popcorn'),
  ('event_title_2', 'Day.'),
  ('event_text', 'Sweet treats and happy faces! Come enjoy ice cream and popcorn with us at Graceview Christian Kids Academy.'),
  ('event_when', 'Friday'),
  ('event_price', 'R35'),
  ('event_where', '111 Gardiner Street, Brakpan'),
  ('event_image', 'images/event-ice-cream.jpeg'),
  ('gallery_title_1', 'Little Moments.'),
  ('gallery_title_2', 'Beautiful Memories.'),
  ('gallery_intro', 'Discover the world of Graceview Christian Pre-School through our photographs and videos.'),
  ('stand_title', 'What We Stand For.'),
  ('fees_kicker', '2027 Fees'),
  ('fees_title_1', 'Simple, Clear'),
  ('fees_title_2', 'Fees.'),
  ('fees_intro', 'Grace View Christian Kids Academy (Graceview Christian Pre-School) fee structure and rates for 2027.'),
  ('bank_holder', 'Grace View Christian Kids Academy'),
  ('bank_name', 'Capitec Bank'),
  ('bank_account', '1696471484'),
  ('bank_type', 'Current'),
  ('bank_branch', '470010'),
  ('bank_reference', 'please use the child''s name and surname.'),
  ('bank_proof', 'WhatsApp it to 074 796 1211, 074 648 0568 or 067 134 2168.'),
  ('guide_title_1', 'Small Steps.'),
  ('guide_title_2', 'Bright Futures.'),
  ('guide_text', 'A simple checklist to help families see how ready their little one is for Grade R: a confident start to big adventures.'),
  ('guide_chips', 'Language & Communication
Early Mathematics
Fine Motor & Pre-Writing
Gross Motor Skills
Social & Emotional
Independence & Self-Care
Attention & Classroom Readiness'),
  ('guide_image', 'images/grade-r-guide.jpeg'),
  ('faq_title_1', 'Questions Parents'),
  ('faq_title_2', 'Often Ask.'),
  ('faq_intro', 'We understand that choosing a preschool is an important decision. Here are some helpful answers.'),
  ('contact_title_1', 'Let''s Begin Your Child''s'),
  ('contact_title_2', 'Journey.'),
  ('contact_intro', 'Have a question about Graceview Christian Pre-School? Reach out and let us help you find the information you need.'),
  ('phone_1', '+27 74 648 0568'),
  ('phone_2', '+27 69 532 3472'),
  ('phone_3', '074 796 1211'),
  ('phone_4', '067 134 2168'),
  ('email', 'graceviewchristiankidsacademy@gmail.com'),
  ('address', '111 Gardiner Street, Brakpan, Johannesburg'),
  ('cta_title_1', 'Every Great Journey Starts with a'),
  ('cta_title_2', 'Little Step.'),
  ('cta_text', 'Get in touch with Graceview Christian Pre-School and discover more about our approach to nurturing young minds.'),
  ('footer_text', 'We would love to welcome you and your little one.'),
  ('official_name', 'Grace View Christian Kids Academy')
on conflict (key) do nothing;

do $$ begin if not exists (select 1 from public.approach_items) then
insert into public.approach_items (title, body, sort_order) values
  ('Christian Values', 'A learning environment inspired by kindness, respect, care, and positive Christian values.', 1),
  ('Nurturing Care', 'Encouraging children to feel welcomed, valued, and supported.', 2),
  ('Learning Through Discovery', 'Encouraging curiosity, exploration, creativity, and a love of learning.', 3),
  ('Growing Together', 'Supporting children''s development through positive and caring experiences.', 4);
end if; end $$;

do $$ begin if not exists (select 1 from public.stand_items) then
insert into public.stand_items (text, sort_order) values
  ('A Caring and Welcoming Environment', 1),
  ('A Focus on Nurturing Young Minds', 2),
  ('Encouraging Curiosity and Discovery', 3),
  ('Christian-Inspired Values', 4);
end if; end $$;

do $$ begin if not exists (select 1 from public.fees) then
insert into public.fees (label, amount, cycle, sort_order) values
  ('Registration Fee', 'R500', 'Once-off', 1),
  ('Babies', 'R900', 'Per month', 2),
  ('Grade RR', 'R800', 'Per month', 3),
  ('Grade R', 'R800', 'Per month', 4),
  ('After Care', 'R450', 'Per month', 5),
  ('Overtime (Late Pickup)', 'R80 / hour', 'Per hour', 6),
  ('Saturday Care', 'R120', 'Per session', 7);
end if; end $$;

do $$ begin if not exists (select 1 from public.faqs) then
insert into public.faqs (question, answer, sort_order) values
  ('What is Graceview Christian Pre-School about?', 'Graceview Christian Pre-School (officially Grace View Christian Kids Academy) is a Christian pre-school committed to educating and nurturing young minds, in a caring environment where children can learn, explore and grow.', 1),
  ('How can I enquire about enrolling my child?', 'Send a message to Joyce on WhatsApp or use the enquiry form below. She will share the current enrolment information with you.', 2),
  ('How can I contact the school?', 'WhatsApp us on +27 74 648 0568 or +27 69 532 3472, call 074 796 1211 or 067 134 2168, or email graceviewchristiankidsacademy@gmail.com.', 3),
  ('Can I arrange a visit or ask questions before enrolling?', 'Questions are always welcome. We are at 111 Gardiner Street, Brakpan, Johannesburg. Message Joyce on WhatsApp to arrange a visit and have your questions answered.', 4),
  ('Where can I find out more about the school''s programmes and fees?', 'Our 2027 fees are listed in the Fees section above, including registration, monthly fees, after care and Saturday care. For programme details, contact Joyce on WhatsApp.', 5);
end if; end $$;

do $$ begin if not exists (select 1 from public.team_members) then
insert into public.team_members (caption, alt, image_url, sort_order) values
  ('Baby Class Teacher', 'Baby Class teacher at Graceview Christian Kids Academy: nurturing little hearts with love, care and God''s truth', 'images/teacher-baby-class.jpeg', 1),
  ('Grade R Teacher', 'Grade R teacher at Graceview Christian Kids Academy: shaping little minds and inspiring big dreams', 'images/teacher-grade-r.jpeg', 2);
end if; end $$;

do $$ begin if not exists (select 1 from public.gallery_items) then
insert into public.gallery_items (media_type, url, caption, sort_order) values
  ('image', 'images/image1.jpeg', 'Photo 1 from Graceview Christian Pre-School in Brakpan', 1),
  ('image', 'images/image2.jpeg', 'Photo 2 from Graceview Christian Pre-School in Brakpan', 2),
  ('image', 'images/image3.jpeg', 'Photo 3 from Graceview Christian Pre-School in Brakpan', 3),
  ('image', 'images/image4.jpeg', 'Photo 4 from Graceview Christian Pre-School in Brakpan', 4),
  ('image', 'images/image5.jpeg', 'Photo 5 from Graceview Christian Pre-School in Brakpan', 5),
  ('image', 'images/image6.jpeg', 'Photo 6 from Graceview Christian Pre-School in Brakpan', 6),
  ('image', 'images/image7.jpeg', 'Photo 7 from Graceview Christian Pre-School in Brakpan', 7),
  ('image', 'images/image8.jpeg', 'Photo 8 from Graceview Christian Pre-School in Brakpan', 8),
  ('image', 'images/image9.jpeg', 'Photo 9 from Graceview Christian Pre-School in Brakpan', 9),
  ('image', 'images/image10.jpeg', 'Photo 10 from Graceview Christian Pre-School in Brakpan', 10);
end if; end $$;
-- Done. Now add the environment variables in Vercel (see SETUP.md).
