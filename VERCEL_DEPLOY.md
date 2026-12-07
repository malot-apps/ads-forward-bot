# TelePulse — Dual Mini App Deployment Guide (Vercel + Direct Backend)

TelePulse এখন দুটি মোডেই কাজ করার জন্য প্রস্তুত — যেকোনো সময় যেটি চালু থাকবে সেটিই ব্যবহার করতে পারবেন।

---

## মোড ১: Vercel Frontend + Persistent Backend (Recommended when using Vercel)

যেহেতু TelePulse-এর Telegram Bot, SQLite ডাটাবেস, অটো-পোস্ট শিডিউলার এবং Monetag Postback রিসিভার ব্যাকএন্ড সার্ভারে (`server.ts`) চলে, তাই **Frontend Vercel-এ** এবং **Backend পার্সিস্টেন্ট সার্ভারে (VPS / Oracle Cloud / Render)** চালাবেন।

### Vercel-এ সেটআপ করার ধাপ:
1. প্রজেক্টটি GitHub-এ push করুন (`vercel.json` ইতিমধ্যেই যুক্ত আছে)।
2. Vercel-এ **Add New → Project** থেকে রিপোজিটরি ইমপোর্ট করুন:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Vercel-এর **Settings → Environment Variables**-এ নিচের ভেরিয়েবলটি যোগ করুন:
   - Name: `VITE_API_BASE_URL`
   - Value: `https://YOUR_BACKEND_DOMAIN` (শেষে `/` ছাড়া, যেমন ড্যাশবোর্ডের `Mini App Management` পেজ থেকে কপি করা Backend Origin)
4. **Deploy** করুন। আপনার Mini App-এর Vercel URL হবে:
   `https://your-project.vercel.app/miniapp`
5. TelePulse Admin Dashboard → **Mini App Management**-এ গিয়ে Active URL হিসেবে `https://your-project.vercel.app/miniapp` সেভ করুন এবং **@BotFather**-এ `/setmenubutton` বা `/newapp`-এ একই URL দিন।

> ব্যাকএন্ড সার্ভারে `server.ts` ইতিমধ্যেই `https://*.vercel.app` এবং সেভ করা `miniapp_url`-এর অরিজিনের জন্য নিরাপদ CORS অনুমোদন করে। অ্যাডমিন ড্যাশবোর্ডও Vercel থেকে চালাতে চাইলে ব্যাকএন্ডের `.env`-এ `CORS_ORIGINS=https://your-project.vercel.app` যোগ করুন।

---

## মোড ২: Direct Backend URL (সবকিছু এক সার্ভারে)

যদি আপনার ব্যাকএন্ড সার্ভারের (VPS / Cloud Run / ডোমেইন) নিজস্ব HTTPS লিংক থাকে, তবে Vercel ছাড়াই সরাসরি ব্যবহার করতে পারেন:
- Mini App URL: `https://YOUR_BACKEND_DOMAIN/miniapp`
- Admin Dashboard → **Mini App Management**-এ `Use This URL` বাটনে ক্লিক করে Save করলেই বট ও মেইন পোস্ট নতুন লিংক ব্যবহার করবে।

---

## Monetag Postback URL (সর্বদা ব্যাকএন্ডে)
Monetag ড্যাশবোর্ডে Postback URL সবসময় **Backend URL**-এ সেট করবেন:
`https://YOUR_BACKEND_DOMAIN/api/monetag/postback?ymid={ymid}&zone_id={zone_id}&reward_event_type={reward_event_type}&secret=YOUR_POSTBACK_SECRET`
