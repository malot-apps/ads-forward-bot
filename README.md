# TelePulse — টেলিগ্রাম অটোমেশন ও Monetag মনিটাইজেশন প্ল্যাটফর্ম (Free Edition)

**TelePulse** একটি সম্পূর্ণ স্বয়ংসম্পূর্ণ (self-hosted) টেলিগ্রাম অটোমেশন প্ল্যাটফর্ম। প্রতিটি ইউজার কোনো সোর্স কোড এডিট না করেই নিজের **Telegram Bot** ও **Monetag** অ্যাকাউন্ট দিয়ে আলাদা ড্যাশবোর্ড ও মিনি অ্যাপ চালাতে পারবেন।

---

## ১. কোন সেটিংস কে দেবেন? (সহজ পার্থক্য)

| ধরন | কারা সেট করবেন? | কী কী দিতে হয়? | কোথায় সংরক্ষিত হয়? |
| :--- | :--- | :--- | :--- |
| **সার্ভার এনভায়রনমেন্ট ভ্যারিয়েবল (`.env`)** | যিনি সার্ভার বা VPS হোস্ট করছেন | `ENCRYPTION_KEY`, `APP_URL`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `REDIS_URL` | সার্ভারের `.env` ফাইল (কখনো ডেটাবেসে নয়) |
| **ব্যবহারকারীর সেটআপ (বাংলা উইজার্ড)** | প্ল্যাটফর্মের মালিক প্রথম লগইনে ড্যাশবোর্ড থেকেই | অ্যাডমিন ইউজারনেম/পাসওয়ার্ড, Telegram Bot Token, Owner Telegram ID, Monetag Zone ID ও Postback Secret | **AES-256-GCM এনক্রিপ্টেড** অবস্থায় ডেটাবেসে |

> **নিরাপত্তা:** আপনার Bot Token বা Monetag Secret কখনোই ব্রাউজারের JavaScript-এ প্লেইনটেক্সট আকারে পাঠানো হয় না; শুধুমাত্র মাস্ক করা রূপ (`123456••••••••9xyz`) দেখানো হয়।

---

## ২. প্রথমবার সেটআপ (৬ ধাপের বাংলা সেটআপ উইজার্ড)

সার্ভার চালু করে ব্রাউজারে আপনার ডোমেইন বা `http://localhost:3000` খুললেই স্বয়ংক্রিয়ভাবে বাংলা সেটআপ উইজার্ড চালু হবে:

1. **অ্যাডমিন অ্যাকাউন্ট তৈরি:** একমাত্র মালিকের (Single Owner) ইউজারনেম ও পাসওয়ার্ড সেট করুন।
2. **টেলিগ্রাম বট টোকেন:** `@BotFather` থেকে প্রাপ্ত বট টোকেন দিন — সিস্টেম লাইভ `getMe` কল করে বট যাচাই করবে ও এনক্রিপ্ট করে সেভ করবে।
3. **টেলিগ্রাম ওনার আইডি:** `@userinfobot` থেকে প্রাপ্ত আপনার সংখ্যাসূচক ইউজার আইডি দিন এবং চাইলে টেস্ট মেসেজ পাঠিয়ে যাচাই করুন।
4. **Monetag Zone ID ও Postback Secret:** আপনার Monetag Zone ID দিন এবং শক্তিশালী Postback Secret তৈরি করুন (অটো-জেনারেট অপশনসহ)। এরপর কপিযোগ্য Postback URL Monetag ড্যাশবোর্ডে বসিয়ে দিন।
5. **কনফিগারেশন যাচাই:** সব তথ্য ঠিক আছে কি না রিভিউ করুন এবং প্রয়োজনে যেকোনো ধাপ এডিট করুন।
6. **প্ল্যাটফর্ম সক্রিয় করুন:** বাটনে ক্লিক করলেই অটো-পোস্ট, অটো-ডিলিট ও টেলিগ্রাম বট পোলিং চালু হয়ে যাবে।

---

## ৩. ফ্রি হোস্টিংয়ের বাস্তবতা ও Oracle Cloud Always Free গাইড

### কেন স্লিপিং ফ্রি হোস্টিং কাজ করে না?
- যেসব ফ্রি সার্ভিস ১৫ মিনিট পর অ্যাপ স্লিপ/হাইবারনেট করে দেয়, সেখানে টেলিগ্রাম অটো-পোস্টিং, ৫ ঘণ্টা পর অটো-ডিলিট এবং Monetag পোস্টব্যাক সময়মতো কাজ করবে না।
- ভুয়া আপটাইম পিং (fake uptime ping) দিয়ে স্লিপ ঠেকানো নিরাপদ বা নির্ভরযোগ্য সমাধান নয়।

### সেরা ফ্রি সমাধান: Oracle Cloud Always Free VPS
Oracle Cloud Always Free VM ২৪/৭ চালু থাকে এবং কোনো স্লিপ লিমিট নেই (ARM A1 বা AMD E2.1.Micro ১ GB RAM)।

১. **Oracle Cloud-এ Ubuntu 22.04/24.04 VM তৈরি করুন** এবং VCN Security List ও Ubuntu ফায়ারওয়ালে পোর্ট `80` ও `443` খুলুন:
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

২. **১ GB RAM মাইক্রো VM হলে ২ GB Swap যোগ করুন:**
```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

৩. **Docker ও Docker Compose ইনস্টল করুন:**
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

৪. **`.env` তৈরি ও এনক্রিপশন কী সেট করুন:**
```bash
cp .env.example .env
openssl rand -hex 32   # .env-এর ENCRYPTION_KEY-তে বসান
openssl rand -hex 24   # .env-এর POSTGRES_PASSWORD ও DATABASE_URL-এ বসান
```
`.env`-এ `APP_URL=https://your-domain.com` সেট করুন। (Bot Token বা Monetag Secret `.env`-এ না দিলেও চলবে — সেগুলো সেটআপ উইজার্ড থেকেই এনক্রিপ্ট হয়ে সেভ হবে।)

৫. **ফ্রন্টএন্ড বিল্ড ও Docker Compose চালু করুন:**
```bash
npm ci && npm run build
docker compose -f vps-stack/docker-compose.yml up -d --build
```

৬. **HTTPS (SSL) চালু করুন (Telegram Mini App-এর জন্য বাধ্যতামূলক):**
```bash
sudo apt install -y certbot
sudo certbot certonly --standalone -d your-domain.com
cp vps-stack/nginx/nginx-ssl.conf.template vps-stack/nginx/nginx.conf
sed -i 's/YOUR_DOMAIN.COM/your-domain.com/g' vps-stack/nginx/nginx.conf
docker compose -f vps-stack/docker-compose.yml restart nginx
```

---

## ৪. লোকেল ডেভেলপমেন্ট / প্রিভিউ চালানোর নিয়ম

```bash
npm install
npm run dev
```
অ্যাপটি `http://localhost:3000`-এ চালু হবে (SQLite ডেটাবেস সহ)।

---

## ৫. Monetag 3-Step পোস্টব্যাক সেটআপ

1. Monetag ড্যাশবোর্ডে **Telegram Mini App (Rewarded Interstitial)** জোন তৈরি করুন।
2. ড্যাশবোর্ডের **Monetag Configuration** অথবা সেটআপ উইজার্ডের **ধাপ ৪** থেকে Postback URL কপি করে Monetag-এ পেস্ট করুন:
   `https://your-domain.com/api/monetag/postback?ymid={ymid}&zone_id={zone_id}&event_type={event_type}&reward_event_type={reward_event_type}&estimated_price={estimated_price}&secret=YOUR_SECRET`
3. শুধুমাত্র সার্ভার-সাইড `reward_event_type=valued` পোস্টব্যাক পেলেই ধাপ ১/৩, ২/৩ ও ৩/৩ আনলক হয়।

---

## ৬. রিস্টার্ট রিকভারি, ব্যাকআপ ও ভবিষ্যৎ SaaS সক্ষমতা

- **রিস্টার্ট রিকভারি:** সার্ভার রিস্টার্ট হলেও চলমান পোস্টিং কিউ (`auto_post`) এবং নির্ধারিত ডিলিট জব (`delete_post`) ডেটাবেস থেকে স্বয়ংক্রিয়ভাবে পুনরুদ্ধার হয়।
- **ব্যাকআপ ও রিস্টোর:** ড্যাশবোর্ডের **Backup & Restore** থেকে JSON স্ন্যাপশট নেওয়া যায় (এতে কখনোই এনক্রিপ্টেড বট টোকেন বা সিক্রেট এক্সপোর্ট হয় না)। VPS-এ PostgreSQL ব্যাকআপের জন্য `vps-stack/scripts/backup.sh` ও `restore.sh` রয়েছে।
- **SaaS রেডি আর্কিটেকচার:** প্রতিটি টেবিল ও কোয়েরি `tenants` টেবিল ও `tenant_id` আইসোলেশন কাঠামো অনুসরণ করে। বর্তমান **Free Edition**-এ কোনো পেমেন্ট গেটওয়ে বা পাবলিক সাইন-আপ নেই, তবে ভবিষ্যতে সহজেই মাল্টি-টেন্যান্ট সাবস্ক্রিপশন যোগ করা যাবে।

---

## ৭. Render প্রোডাকশন ডিপ্লয়মেন্ট ও কনফিগারেশন গাইড

Render-এ প্রতিটি GitHub আপডেট বা রিডপ্লয়ের পর কন্টেইনারের লোকাল ফাইল মুছে যায়। তাই **Render Environment Variables** (সিক্রেট ও ডিপ্লয়মেন্ট সেটিংস) এবং **Render Persistent Disk** (ডাইনামিক অ্যাপ ডাটা ও SQLite) আলাদাভাবে সংরক্ষণ করা হয়েছে।

### ধাপ ১: Render Persistent Disk যুক্ত করুন (`/var/data`)
1. Render Dashboard → আপনার Web Service → **Disks** ট্যাবে যান।
2. **Add Disk** ক্লিক করে নিচের সেটিংস দিন:
   - **Name:** `telepulse-data`
   - **Mount Path:** `/var/data`
   - **Size:** `1 GB` (বা প্রয়োজন অনুযায়ী)

**Persistent Disk-এ যা সংরক্ষিত থাকে (`/var/data/telepulse.db` ও `/var/data/uploads/`):**
- ডাইনামিক অ্যাডমিন সেটিংস (পোস্টিং ইন্টারভাল, অটো-ডিলিট সময়, Mini App শিরোনাম/সাবটাইটেল, ব্যানার ইমেজ আপলোড)
- টেলিগ্রাম Destinations (গ্রুপ/চ্যানেল), Templates, Main Posts ও Posting Queue/History
- Visitors, Referrals, Ad Verification Sessions (`ymid`), Monetag Postback Events ও Audit Logs
- (Env var সেট না থাকলে) উইজার্ডে দেওয়া এনক্রিপ্টেড ক্রেডেনশিয়াল

### ধাপ ২: Render Environment Variables সেট করুন
Render → **Environment** ট্যাবে নিচের এনভায়রনমেন্ট ভ্যারিয়েবলগুলো যোগ করুন:

| Key | আবশ্যিক? | বিবরণ ও উদাহরণ |
| :--- | :--- | :--- |
| `NODE_ENV` | হ্যাঁ | `production` |
| `DATA_DIR` | হ্যাঁ | `/var/data` (Render Persistent Disk মাউন্ট পাথ) |
| `APP_URL` | হ্যাঁ | `https://your-service.onrender.com` (সার্ভিসের পাবলিক HTTPS URL) |
| `ENCRYPTION_KEY` | হ্যাঁ | ৬৪ অক্ষরের হেক্স স্ট্রিং (`openssl rand -hex 32`) — AES-256-GCM এনক্রিপশনের জন্য |
| `SESSION_SECRET` | হ্যাঁ | ৬৪ অক্ষরের হেক্স স্ট্রিং (`openssl rand -hex 32`) — রিডপ্লয়ের পরও অ্যাডমিন সেশন টোকেন ভ্যালিড রাখতে |
| `ADMIN_USERNAME` | প্রোডাকশনে প্রস্তাবিত | অ্যাডমিন ড্যাশবোর্ডের মালিকের ইউজারনেম |
| `ADMIN_PASSWORD` | প্রোডাকশনে প্রস্তাবিত | অ্যাডমিন ড্যাশবোর্ডের শক্তিশালী পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) |
| `TELEGRAM_BOT_TOKEN` | প্রোডাকশনে প্রস্তাবিত | `@BotFather` থেকে পাওয়া বট টোকেন |
| `TELEGRAM_OWNER_ID` | প্রোডাকশনে প্রস্তাবিত | আপনার সংখ্যাসূচক টেলিগ্রাম ইউজার আইডি |
| `MONETAG_ZONE_ID` | প্রোডাকশনে প্রস্তাবিত | আপনার Monetag Telegram Mini App Zone ID |
| `MONETAG_POSTBACK_SECRET` | প্রোডাকশনে প্রস্তাবিত | Monetag পোস্টব্যাক যাচাইয়ের গোপন সিক্রেট (কমপক্ষে ৮ অক্ষর) |
| `MINIAPP_URL` | ঐচ্ছিক | নির্দিষ্ট Mini App URL লক করতে চাইলে (যেমন Vercel URL: `https://your-app.vercel.app/miniapp`); খালি রাখলে `APP_URL/miniapp` বা ড্যাশবোর্ডে সেট করা URL ব্যবহার হয় |
| `CORS_ORIGINS` | ঐচ্ছিক | Vercel বা আলাদা ডোমেইন থেকে Mini App চালালে কমা-সেপারেটেড অরিজিন দিন (যেমন `https://your-app.vercel.app`) |

### এনভায়রনমেন্ট ভ্যারিয়েবল অগ্রাধিকার (Precedence) ও সেফগার্ড নিয়ম
1. **Env Var সবসময় অগ্রাধিকার পায়:** Render Environment Variables-এ যে মান সেট করা থাকবে, অ্যাপ সবসময় সেটিই ব্যবহার করবে (Bot, Monetag, Auth ও Mini App API জুড়ে)।
2. **খালি ডেটাবেস ভ্যালু কখনো Env Secret ওভাররাইট করবে না:** ড্যাশবোর্ড সেটিংস সেভ, সেটআপ উইজার্ড বা ব্যাকআপ রিস্টোর করলেও Render Env-এ থাকা সিক্রেট কখনো মুছে বা পরিবর্তন হয়ে যাবে না; ড্যাশবোর্ডে সেগুলো `Managed via Render Env` হিসেবে লক অবস্থায় দেখাবে।
3. **রিস্টার্ট ও GitHub আপডেট-নিরাপদ:** GitHub থেকে নতুন কোড ডিপ্লয় হলেও `/var/data/telepulse.db` এবং `/var/data/uploads/` অক্ষত থাকে এবং বিদ্যমান ডেটাবেস বা এনক্রিপ্টেড সিক্রেট কখনো রিসেট হয় না।

### ধাপ ৩: Build ও Start Command
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
