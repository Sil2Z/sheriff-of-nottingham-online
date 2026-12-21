# 🏰 ผู้ตรวจการแห่งนอตทิงแฮม (Sheriff of Nottingham Online)

บอร์ดเกมแนวบลัฟฟิ่งและเจรจาต่อรองยอดนิยม ในรูปแบบเว็บเกมออนไลน์แบบ Real-time สำหรับเล่นกับเพื่อน 3–5 คน

## ✨ ฟีเจอร์หลัก
- **ระบบเลือกห้องอัตโนมัติ (Live Room Browser):** เห็นห้องของเพื่อนที่หน้าแรก กดเข้าได้เลยไม่ต้องส่งรหัส
- **ระบบสมัครสมาชิก & สถิติ:** สมัครสมาชิกด้วย Username + รหัสผ่าน เก็บสถิติจำนวนเกมที่เล่น, ชนะ, คะแนนสูงสุด, ทองสะสม และกระดาน **🏆 อันดับผู้เล่น** (หรือกดเล่นแบบ Guest ได้ทันที)
- **รองรับฐานข้อมูล PostgreSQL ถาวร:** เชื่อมต่อ `DATABASE_URL` ของ Neon / Supabase ได้ทันที (และมีโหมดเก็บลง `data/users.json` อัตโนมัติเมื่อทดสอบบนเครื่อง)
- **กติกามาตรฐานครบชุด (3–5 คน):** ตลาดแลกเปลี่ยน, จัดถุงสินค้า, ประกาศสินค้า, เจรจาติดสินบน, เปิดตรวจ/ค่าปรับ, โบนัส King/Queen และบอท AI

---

## ☁️ วิธีนำขึ้นโฮสฟรี (ปิดคอมก็ยังเล่นได้ 24 ชม.)

### ขั้นตอนที่ 1: สร้างฐานข้อมูล PostgreSQL ฟรี (เพื่อให้ไอดีสมาชิกไม่หาย)
แนะนำ **[Neon.tech](https://neon.tech)** หรือ **[Supabase.com](https://supabase.com)** (ฟรี ไม่ต้องใช้บัตรเครดิต):
1. สมัครและสร้างโปรเจกต์ใหม่ (เลือก Region **Singapore** เพื่อให้เร็วสำหรับไทย)
2. ก๊อปปี้ **Connection String (`DATABASE_URL`)** รูปแบบ `postgresql://...` เก็บไว้

### ขั้นตอนที่ 2: อัปโหลดโค้ดขึ้น GitHub
```bash
git init
git add .
git commit -m "Sheriff of Nottingham Online with Auth & Room Browser"
```
จากนั้นสร้าง Repo บน GitHub แล้ว push ขึ้นไป

### ขั้นตอนที่ 3: เปิดเว็บฟรีบน Render.com
1. เข้า **[Render.com](https://render.com)** ล็อกอินด้วย GitHub
2. กด **New +** → **Web Service** → เลือก Repo เกมของคุณ *(Render จะอ่านค่าจาก `render.yaml` ให้อัตโนมัติ)*
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: **Free**
3. ในช่อง **Environment Variables** ให้วางค่า `DATABASE_URL` ที่ได้จากขั้นตอนที่ 1
4. กด **Deploy Web Service** รอ ~2 นาที จะได้ลิงก์ถาวร (เช่น `https://sheriff-of-nottingham-online.onrender.com`) ส่งให้เพื่อนเล่นได้ทันที!

---

## 💻 วิธีรันบนเครื่องตัวเอง
```bash
npm install
npm start
```
เปิดเบราว์เซอร์ไปที่ `http://localhost:3000` (หรือดับเบิลคลิก `start-online.bat` เพื่อสร้างลิงก์ผ่าน Cloudflare Tunnel)
