# Training Matrix 2027

## เตรียมระบบ

ใช้โปรเจกต์ Firebase แยกสำหรับระบบนี้ กฎ firestore.rules ในชุดนี้ปิดการอ่านและเขียนตรงจากเว็บทั้งฐานข้อมูล หากใช้โปรเจกต์ร่วมต้องรวมกฎกับระบบเดิมก่อน deploy ตรวจสอบการอนุมัติจากองค์กรสำหรับเก็บข้อมูลบุคลากรและลายเซ็น โดยเฉพาะเมื่อบัญชีเจ้าของเป็น Gmail ส่วนตัว

1. สร้าง Firestore Database (default) และเปิด Authentication → Sign-in method → Google ตั้ง Support email ให้เรียบร้อย ใช้แผนที่รองรับ Cloud Functions และตั้งงบประมาณ
2. ใน Project settings → Your apps เพิ่ม Web app แล้วคัดลอกค่า apiKey, authDomain, projectId, appId ของเว็บลง docs/config.js ห้ามใส่ private key หรือ service account ในเว็บ
3. ใช้ Node.js 22 และ Firebase CLI ที่เครื่องผู้ดูแล เปิด PowerShell ในโฟลเดอร์ที่มี firebase.json คำสั่งด้านล่างใช้ PROJECT_ID แทนรหัสจริง
4. เมื่อ Firebase CLI ถาม TRAINING_OWNER ให้กรอกอีเมล Super Admin ขององค์กร ข้อมูลนี้อยู่ใน functions/.env ตามโปรเจกต์ เก็บไฟล์นี้นอก Git และกำหนดให้เหมือนเดิมเมื่อเปลี่ยนเครื่อง

```powershell
npm install --global firebase-tools
firebase login
npm --prefix functions install
node functions/policy.test.js
firebase deploy --only functions:training,firestore:rules --project PROJECT_ID
```

5. นำ source ชุดนี้เข้า GitHub repository ที่องค์กรอนุญาต ตั้ง Settings → Pages → Deploy from a branch → main → /docs อย่านำทะเบียนตำแหน่งหรือไฟล์ผู้ตอบเข้า repository ตรวจสิทธิ์การเผยแพร่ GitHub Pages แยกจากสิทธิ์ repository
6. เพิ่มชื่อโฮสต์ Pages ใน Firebase Authentication → Settings → Authorized domains เช่น organization.github.io โดยไม่ใส่ path เปิดเว็บด้วย HTTPS ทดสอบ Google login และการออกจากระบบ
7. ครั้งแรก Super Admin เลือกไฟล์ Training-Centers-private.json ที่ส่งแยกไว้เพื่อตั้งต้น 50 Cost Centers ทำได้ครั้งเดียวต่อฐานข้อมูล จากนั้นใช้ Import Excel เลือกไฟล์จริงทีละ Cost Center ตรวจการจับคู่ก่อนกด Import draft ไฟล์จากเครื่องหรือข้อมูลเดิมใน Browser ไม่ย้ายอัตโนมัติ
8. เมนู Users & Access กำหนดอีเมลแอดมินและขอบเขต Cost Center ตรวจด้วยบัญชีที่ไม่มีสิทธิ์ด้วย

## การใช้งาน

กด Preview Matrix → Edit Matrix แก้ชื่อ อีเมล และข้อกำหนดแล้วกด Done รอ Saved to Firebase การนำเข้าบันทึกข้อมูลที่อ่านจากชีทและคำขอปรับตำแหน่ง ไม่มีการเก็บไฟล์ Excel ต้นฉบับ การนำเข้าซ้ำจะทับ Draft ของแผนกนั้น

กด Start approval เพื่อล็อกข้อมูล แล้ว Copy link ส่งให้ผู้เกี่ยวข้องด้วยตนเอง ใช้ลิงก์เดียวต่อ Cost Center ผู้รับต้องเปิดลิงก์และใช้ Google ขององค์กร เมื่อถึงขั้นของตนจึงจะเห็นปุ่มลงนาม ผู้ที่เปิดหน้าค้างไว้ต้องรีเฟรชหลังคนก่อนหน้าลงนาม ลำดับคือ Prepared → Reviewed → Approved ใช้บัญชีต่างกันทั้งสามคน ไม่มีการส่งอีเมลอัตโนมัติ

เซ็นบนหน้าจอและเลือกเก็บลายเซ็นสำหรับบัญชีนั้นได้ ต้องกดยืนยันใหม่ทุกครั้ง สำเนาลายเซ็นในเอกสารจะแสดงแก่ผู้ที่มีสิทธิ์ดูเอกสาร การส่งกลับหรือเปิด Draft ใหม่ต้องระบุเหตุผลและลงนามใหม่ ประวัติที่ลงนามแล้วเก็บใน Firestore

## ขอบเขตและการทดสอบก่อนเปิดใช้

- เว็บเรียก callable function training ใน asia-southeast1 ฟังก์ชันตรวจ Google provider อีเมลที่ยืนยันแล้ว สิทธิ์ และ revision ฝั่ง server เฉพาะเจ้าของกำหนดสิทธิ์และนำเข้าไฟล์ ข้อมูลที่ล็อกจะใช้ Company requirements ฉบับที่มีตอนเริ่มอนุมัติ
- ข้อมูลอยู่ใน training2027/settings และ collections ย่อย centers, events, history ส่วนลายเซ็นส่วนตัวอยู่ใน trainingSignatures แยกตาม UID ระบบจำกัดข้อมูล JSON ต่อเอกสารไว้ที่ 900,000 ไบต์และอ่านข้อมูลของศูนย์ที่มีสิทธิ์พร้อมกัน ทดสอบขนาดจริงก่อนขยายใช้งานทุกแผนก
- ทดสอบใน Firebase แยกก่อนใช้งานจริงด้วยข้อมูลที่ได้รับอนุญาต ตรวจการเปิดลิงก์ผิดบัญชี การแก้พร้อมกัน การส่งกลับ การพิมพ์ PDF และการกู้ข้อมูลเมื่อการบันทึกล้มเหลว
- ลายเซ็นเป็นลายมือบนหน้าจอพร้อมบัญชีและเวลาฝั่งเซิร์ฟเวอร์ ไม่มีใบรับรองลงนาม PDF
- หากพบข้อความ Changes not saved ให้จดข้อมูลที่ยังไม่ได้บันทึกแล้ว reload เพื่อดึงฉบับล่าสุด
- เอกสาร Firebase https://firebase.google.com/docs/functions/get-started และ https://firebase.google.com/docs/auth/web/google-signin
