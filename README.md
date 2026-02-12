# LINE AI Search Bot 🤖

Cloudflare Worker ที่เชื่อมต่อ **LINE Messaging API** กับ **Cloudflare AI Search** (AutoRAG)

ผู้ใช้ส่งข้อความผ่าน LINE → Worker ค้นหาข้อมูลจาก AI Search → ตอบกลับพร้อมแหล่งอ้างอิง

## 🚀 Setup

### 1. ติดตั้ง Dependencies

```bash
npm install
```

### 2. ตั้งค่า Environment Variables

แก้ไข `wrangler.toml`:

```toml
[vars]
CF_ACCOUNT_ID = "ใส่ Cloudflare Account ID"
AI_SEARCH_NAME = "ใส่ชื่อ AI Search instance"
```

### 3. ตั้งค่า Secrets

```bash
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put CF_AI_SEARCH_TOKEN
```

### 4. Deploy

```bash
npm run deploy
```

### 5. ตั้ง Webhook URL ใน LINE

1. ไปที่ [LINE Developers Console](https://developers.line.biz/console/)
2. เลือก Channel → Messaging API
3. ใส่ Webhook URL: `https://line-ai-search-bot.<your-subdomain>.workers.dev/webhook`
4. เปิด **Use webhook** ✅
5. ปิด **Auto-reply messages** ❌

## 🧪 ทดสอบ Local

```bash
npm run dev
# แล้วเปิด http://localhost:8787/ เพื่อเช็ค health
```

## 💬 การใช้งาน

| คำสั่ง | ผลลัพธ์ |
|--------|---------|
| พิมพ์คำถาม | ค้นหาข้อมูลจาก AI Search |
| `/help` | แสดงวิธีใช้ |
| `ช่วยเหลือ` | แสดงวิธีใช้ |
