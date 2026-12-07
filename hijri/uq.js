// تقويم أم القرى الرسمي من 1356 إلى 1500 هـ (جداول KACST كما جمعها van Gent)
// كل سنة 3 خانات hex: بت لكل شهر، 1 = الشهر 30 يوم و 0 = 29 يوم
// وفيه شهر واحد بس طوله 28 يوم في التقويم المنشور: شعبان 1364
const START = -11981; // رقم يوم 1 محرم 1356 من 1/1/1970
const HEX = '4d4d5564b497d55555555d55755d55555555d556d5555ea5d2aaaacd5655572da9555aaa55552da6d55a55574dd53d54556d552d5d55d54d4565552da5d55aad56aad4b52aa574ae97656cb55aaaa554ad95d2da5d9db2ba4b4aa552b5575b6abd2bc4b89a9552d5adb6a6d4dc9d92aa69562ae56d36ab55aaa94d49d95d2ba5b55aad55a9a92e26e55dada6d46a554ba9754eaae5acba9d92b2564bcab55ab556d2ea5e4aa9552daad36c7596d269552da5b4ba9ba3b4b69b52aa64b696d2ec6d9eb2d54d2aa564ae96dd6ab54b29a9352ba57536ab56aae93';
export const Y0 = 1356;
const YRS = [];
for (let i = 0; i < HEX.length; i += 3) YRS.push(parseInt(HEX.slice(i, i + 3), 16));
export const Y1 = Y0 + YRS.length - 1;
export const monthLen = (y, m) => (y === 1364 && m === 8 ? 28 : (YRS[y - Y0] >> (m - 1)) & 1 ? 30 : 29);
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
