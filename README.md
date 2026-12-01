# Aufa Jaya Management System — Production Ready (Next.js + Supabase + Vercel)

Aplikasi full-stack **produksi bersih (tanpa data dummy)** siap langsung di-upload ke **GitHub** dan di-deploy ke **Vercel** dengan database **Supabase PostgreSQL**.

## Panduan Deploy ke Vercel (5 Langkah Cepat)

### 1. Buat Project Supabase
1. Buka [supabase.com](https://supabase.com) → **New Project**.
2. Masuk ke **SQL Editor** → salin dan jalankan **1 file saja**: `supabase/PRODUCTION_SETUP.sql`.
   *(File ini sudah menggabungkan seluruh tabel, RLS, Pipeline Sales, Sumber Lead, Manager Sales/Marketing, Perhitungan Ranking, & Login NIP tanpa data dummy).*

### 2. Buat Akun Admin Pertama
1. Di Supabase Dashboard → **Authentication → Users → Add User**:
   - Email: `adm001@nip.local`
   - Password: *(buat password Admin kamu)*
   - Centang **Auto Confirm User** → Create User → salin **User UID**-nya.
2. Jalankan SQL berikut di Supabase SQL Editor (ganti `PASTE_UID_ADMIN_DI_SINI`):
   ```sql
   INSERT INTO public.users (id, nip, username, full_name, email, role, is_active)
   VALUES ('PASTE_UID_ADMIN_DI_SINI', 'ADM001', 'adm001', 'Administrator', 'adm001@nip.local', 'ADMIN', TRUE);
   ```

### 3. Push ke GitHub
```bash
git init
git add .
git commit -m "Initial production release: Sales Monitoring System"
git branch -M main
git remote add origin https://github.com/USERNAME/sales-monitoring-system.git
git push -u origin main
```

### 4. Deploy ke Vercel
1. Buka [vercel.com](https://vercel.com) → **Add New Project** → pilih repository GitHub tadi.
2. Masukkan **Environment Variables** (ambil dari Supabase → Settings → API):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Klik **Deploy**.

### 5. Mulai Gunakan di Produksi
- Login dengan NIP `ADM001` dan password Admin yang kamu buat.
- Masuk ke **Master Data → Akun Login** untuk membuat akun **Sales, Marketing, Manager Sales, dan Manager Marketing** menggunakan **NIP & Password**!
