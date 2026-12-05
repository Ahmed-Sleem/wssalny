/**
 * Offline 12-Word Family Recovery Phrase Generator
 * 256 distinct easy-to-transcribe words -> 96 bits of cryptographic entropy.
 */
const WORDLIST_256 = [
  "able","acorn","acre","actor","adapt","added","adopt","adult","after","again","agree","ahead",
  "amber","angel","apple","apron","arena","argue","arise","armor","arrow","aside","atlas","audio",
  "avoid","awake","award","badge","baker","basic","basin","beach","beans","beard","beast","begin",
  "bench","berry","birth","blade","blame","blank","blast","blaze","blend","bless","blink","block",
  "bloom","blown","board","boast","bonus","booth","bound","brain","brake","brand","brave","bread",
  "break","brick","bride","brief","bring","broad","brook","brown","brush","build","bunch","burst",
  "cabin","cable","camel","canal","candy","canoe","cargo","carry","carve","catch","cause","cease",
  "cedar","chain","chair","chalk","champ","chant","charm","chart","chase","cheap","check","cheer",
  "chess","chest","chief","child","chill","china","choir","chord","civic","claim","clamp","clash",
  "class","clean","clear","clerk","click","cliff","climb","cling","clock","close","cloth","cloud",
  "clown","coach","coast","cobra","cocoa","comet","comic","coral","couch","could","count","court",
  "cover","craft","crane","crash","crate","crawl","craze","cream","creek","crest","crisp","cross",
  "crowd","crown","crisp","crush","crust","curve","cycle","daily","dairy","dance","dated","dealt",
  "debut","decay","defer","delta","dense","depot","depth","derby","desk","diary","digit","diner",
  "dirty","disco","ditch","diver","dizzy","dodge","donor","donut","doubt","dough","dozen","draft",
  "drain","drama","drank","drawn","dream","dress","drift","drill","drink","drive","drone","drove",
  "drums","dryer","ducks","eager","eagle","early","earth","easel","eaten","ebony","edges","eight",
  "elbow","elder","elect","elite","ember","empty","ended","enemy","enjoy","enter","entry","equal",
  "equip","erase","error","essay","evade","event","every","exact","excel","exile","exist","extra",
  "fable","faced","facts","faith","false","fancy","favor","feast","fence","ferry","fetch","fever",
  "fiber","field","fifth","fifty","fight","final","first","fixed","flame","flash","flask","fleet",
  "flesh","flick","float","flock","flood","floor","flora","flour","flown","fluid","flute","focus",
  "force","forge","forth","forty","forum","found","frame","frank","fraud","fresh","front","frost",
  "fruit","fully","funny","gauge","ghost","giant","given","glade","glare","glass","gleam","glide",
  "globe","gloom","glory","gloss","glove","glyph","grace","grade","grain","grand","grant","grape",
];

const UNIQUE_WORDS = [...new Set(WORDLIST_256)].slice(0, 256);

/**
 * Generate a 12-word recovery phrase using unbiased byte indexing on crypto.getRandomValues.
 */
export function generateRecoveryPhrase(wordCount = 12) {
  if (UNIQUE_WORDS.length !== 256) throw new Error("Wordlist must contain 256 unique words");
  const bytes = new Uint8Array(wordCount);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => UNIQUE_WORDS[b]).join(" ");
}
