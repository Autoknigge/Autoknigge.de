/** Fahrzeug- und Maschinenhersteller: Schreibweise korrigieren und Vorschläge machen. */
export const MAKES = [         "Abarth", "Alfa Romeo", "Alpina", "Aston Martin", "Audi", "Bentley", "BMW", "BYD", "Cadillac", "Chevrolet", "Chrysler", "Citroën", "Cupra",         "Dacia", "Daewoo", "Daihatsu", "Dodge", "DS", "Ferrari", "Fiat", "Ford", "Genesis", "Honda", "Hyundai", "Infiniti", "Isuzu", "Iveco", "Jaguar",         "Jeep", "Kia", "Lada", "Lamborghini", "Lancia", "Land Rover", "Lexus", "Lotus", "MAN", "Maserati", "Maybach", "Mazda", "McLaren", "Mercedes",         "MG", "Mini", "Mitsubishi", "Nissan", "Opel", "Peugeot", "Polestar", "Porsche", "Renault", "Rolls-Royce", "Rover", "Saab", "Seat", "Škoda",         "Smart", "SsangYong", "Subaru", "Suzuki", "Tesla", "Toyota", "Volkswagen", "Volvo", "VW",         "Aprilia", "Ducati", "Harley-Davidson", "Kawasaki", "KTM", "Piaggio", "Triumph", "Vespa", "Yamaha",         "Hymer", "Knaus", "Dethleffs", "Fendt", "Claas", "John Deere", "Deutz", "Linde", "Still", "Jungheinrich", "Piaggio", "Multicar", "Unimog"     ].filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a.localeCompare(b, "de"));
const mkKey = s => String(s).toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/š/g, "s").replace(/ë/g, "e").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
function dist(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 0; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
/** „tesla 3“ → „Tesla 3“, „merßedes c200“ → „Mercedes c200“. */
export function fixMake(input) {
  const t = String(input || "").trim().replace(/\s+/g, " "); if (!t) return "";
  const parts = t.split(" ");
  for (const n of [2, 1]) { if (parts.length < n) continue; const k = mkKey(parts.slice(0, n).join("")); const ex = MAKES.find(m => mkKey(m) === k); if (ex) return [ex, ...parts.slice(n)].join(" "); }
  const k = mkKey(parts[0]);
  if (k.length >= 3) { const lim = k.length <= 4 ? 1 : 2; const best = MAKES.filter(m => !m.includes(" ")).map(m => [m, dist(k, mkKey(m))]).filter(x => x[1] <= lim).sort((a, b) => a[1] - b[1])[0]; if (best) return [best[0], ...parts.slice(1)].join(" "); }
  return parts[0].charAt(0).toUpperCase() + parts[0].slice(1) + (parts.length > 1 ? " " + parts.slice(1).join(" ") : "");
}
