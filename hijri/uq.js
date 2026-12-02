// تقويم أم القرى من 1349 إلى 1500 هـ
// كل سنة 3 خانات hex: بت لكل شهر، 1 = الشهر 30 يوم و 0 = 29 يوم
const START = -14462; // رقم يوم 1 محرم 1349 من 1/1/1970
const HEX = 'b69b2aa554ada5d2da6d9eaae94d2ac564aea6d56ad55d4aa9352ba5b53a6b5ea9d52d29a554ad56daea6e4ed1da2aaa95a2da5b9bb27646c95552ab4dbaba5b4da9d52aa592d26d8ed2daad5aa5a4b4979372b6975d69d52c9592b25b4db9d55d2da5d4aa9554daad3aabd2bc4b89a9552d5adb6a6d4dc9d92aa69562ae56d36ab55aaa94d49d95d2ba5b55aad55a9a92e26e55dada6d46a5b27a4d4ad56db5a754f49e92d26a563566b5baab92b2568ba9b55aada5b4da9b52a9a536276575af26d46a95552ad4bd9ba574b69b52a9552da5d4daad96b2e95e2ac9692eaad56ad65d4a';
export const Y0 = 1349;
const YRS = [];
for (let i = 0; i < HEX.length; i += 3) YRS.push(parseInt(HEX.slice(i, i + 3), 16));
export const Y1 = Y0 + YRS.length - 1;
export const monthLen = (y, m) => ((YRS[y - Y0] >> (m - 1)) & 1 ? 30 : 29);
const YSTART = [START];
for (let i = 0; i < YRS.length; i++) { let n = 0; for (let m = 1; m <= 12; m++) n += monthLen(Y0 + i, m); YSTART.push(YSTART[i] + n); }

// هجري ← رقم اليوم (أيام من 1970)، أو null لو التاريخ غير موجود
export function hToDay(y, m, d) {
  if (y < Y0 || y > Y1 || m < 1 || m > 12 || d < 1 || d > monthLen(y, m)) return null;
  let n = YSTART[y - Y0];
  for (let k = 1; k < m; k++) n += monthLen(y, k);
  return n + d - 1;
}

// رقم اليوم ← هجري { y, m, d }، أو null لو خارج الجدول
export function dayToH(n) {
  if (n < YSTART[0] || n >= YSTART[YSTART.length - 1]) return null;
  let i = 0; while (YSTART[i + 1] <= n) i++;
  let rest = n - YSTART[i], m = 1;
  while (rest >= monthLen(Y0 + i, m)) { rest -= monthLen(Y0 + i, m); m++; }
  return { y: Y0 + i, m, d: rest + 1 };
}
