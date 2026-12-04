import type { SmartWord } from '@tashkurgan/shared'

/**
 * The words every student has to practise with, before any teacher has sent a word game: one pack
 * per level. A group's level is matched to a pack by its name ("Elementary 2" → elementary); a name
 * that matches none gets the elementary pack.
 *
 * Kept as plain "english - oʻzbekcha" lines so a teacher can proofread or extend them easily.
 */

export type WordPackId = 'starter' | 'elementary' | 'preIntermediate' | 'intermediate'

const STARTER = `
cat - mushuk
dog - it
bird - qush
fish - baliq
horse - ot
cow - sigir
sheep - qoʻy
chicken - tovuq
apple - olma
banana - banan
bread - non
milk - sut
water - suv
egg - tuxum
tea - choy
red - qizil
blue - koʻk
green - yashil
yellow - sariq
black - qora
white - oq
one - bir
two - ikki
three - uch
four - toʻrt
five - besh
ten - oʻn
mother - ona
father - ota
sister - opa-singil
brother - aka-uka
baby - chaqaloq
boy - oʻgʻil bola
girl - qiz bola
book - kitob
pen - ruchka
pencil - qalam
bag - sumka
desk - parta
chair - stul
table - stol
door - eshik
window - deraza
house - uy
school - maktab
teacher - oʻqituvchi
ball - toʻp
car - mashina
bus - avtobus
sun - quyosh
moon - oy
star - yulduz
tree - daraxt
flower - gul
head - bosh
hand - qoʻl
eye - koʻz
ear - quloq
nose - burun
big - katta
small - kichik
happy - xursand
`

const ELEMENTARY = `
morning - ertalab
evening - kechqurun
night - tun
today - bugun
tomorrow - ertaga
yesterday - kecha
week - hafta
month - oy
year - yil
breakfast - nonushta
lunch - tushlik
dinner - kechki ovqat
kitchen - oshxona
bedroom - yotoqxona
garden - bogʻ
street - koʻcha
city - shahar
village - qishloq
shop - doʻkon
market - bozor
hospital - kasalxona
doctor - shifokor
friend - doʻst
family - oila
money - pul
clothes - kiyim
shoes - poyabzal
hat - shlyapa
coat - palto
rain - yomgʻir
snow - qor
wind - shamol
weather - ob-havo
hot - issiq
cold - sovuq
new - yangi
old - eski
fast - tez
slow - sekin
easy - oson
difficult - qiyin
cheap - arzon
expensive - qimmat
beautiful - chiroyli
hungry - och
tired - charchagan
to eat - yemoq
to drink - ichmoq
to sleep - uxlamoq
to read - oʻqimoq
to write - yozmoq
to swim - suzmoq
to run - yugurmoq
to buy - sotib olmoq
to open - ochmoq
to close - yopmoq
to help - yordam bermoq
to learn - oʻrganmoq
to know - bilmoq
to speak - gapirmoq
`

const PRE_INTERMEDIATE = `
journey - sayohat
luggage - yuk
ticket - chipta
passport - pasport
airport - aeroport
neighbour - qoʻshni
colleague - hamkasb
customer - xaridor
salary - maosh
job interview - ish suhbati
experience - tajriba
advice - maslahat
decision - qaror
opinion - fikr
reason - sabab
result - natija
health - salomatlik
medicine - dori
illness - kasallik
environment - atrof-muhit
pollution - ifloslanish
invention - ixtiro
knowledge - bilim
skill - mahorat
success - muvaffaqiyat
mistake - xato
honest - halol
polite - xushmuomala
brave - jasur
lazy - dangasa
careful - ehtiyotkor
generous - saxiy
patient - sabrli
noisy - shovqinli
crowded - gavjum
dangerous - xavfli
comfortable - qulay
necessary - zarur
to borrow - qarz olmoq
to lend - qarz bermoq
to choose - tanlamoq
to explain - tushuntirmoq
to remember - eslamoq
to forget - unutmoq
to improve - yaxshilamoq
to arrive - yetib kelmoq
to leave - ketmoq
to describe - tasvirlamoq
to agree - rozi boʻlmoq
to complain - shikoyat qilmoq
to prepare - tayyorlamoq
to protect - himoya qilmoq
to compare - solishtirmoq
to save - tejamoq
to spend - sarflamoq
to succeed - muvaffaqiyat qozonmoq
to win - yutmoq
to lose - yutqazmoq
to invite - taklif qilmoq
to share - boʻlishmoq
`

const INTERMEDIATE = `
achievement - yutuq
opportunity - imkoniyat
responsibility - masʼuliyat
challenge - qiyinchilik
behaviour - xulq
confidence - ishonch
attitude - munosabat
influence - taʼsir
ability - qobiliyat
benefit - foyda
disadvantage - kamchilik
evidence - dalil
research - tadqiqot
survey - soʻrovnoma
government - hukumat
society - jamiyat
economy - iqtisodiyot
community - jamoa
generation - avlod
tradition - anʼana
equipment - jihozlar
facilities - sharoitlar
accommodation - turar joy
destination - manzil
reliable - ishonchli
efficient - samarali
obvious - ravshan
reasonable - oqilona
temporary - vaqtinchalik
permanent - doimiy
available - mavjud
essential - muhim
ambitious - maqsadga intiluvchan
confident - oʻziga ishongan
anxious - xavotirli
curious - qiziquvchan
grateful - minnatdor
to achieve - erishmoq
to avoid - chetlab oʻtmoq
to consider - koʻrib chiqmoq
to encourage - ragʻbatlantirmoq
to persuade - koʻndirmoq
to require - talab qilmoq
to reduce - kamaytirmoq
to increase - oshirmoq
to develop - rivojlantirmoq
to suggest - taklif qilmoq
to recognise - tanimoq
to estimate - taxmin qilmoq
to predict - bashorat qilmoq
to argue - bahslashmoq
to admit - tan olmoq
to deny - inkor qilmoq
to deserve - loyiq boʻlmoq
to rely on - tayanmoq
to apply for - ariza bermoq
to cope with - uddalamoq
to take part in - ishtirok etmoq
to get used to - koʻnikmoq
to look forward to - intiqlik bilan kutmoq
`

function parse(text: string): SmartWord[] {
  return text
    .trim()
    .split('\n')
    .map((line) => {
      const [word, translation] = line.split(' - ')
      return { word: word.trim(), translation: translation.trim() }
    })
}

export const WORD_PACKS: Record<WordPackId, SmartWord[]> = {
  starter: parse(STARTER),
  elementary: parse(ELEMENTARY),
  preIntermediate: parse(PRE_INTERMEDIATE),
  intermediate: parse(INTERMEDIATE),
}

/** The pack for a level, by its name. */
export function packForLevel(levelName: string): WordPackId {
  const name = levelName.toLowerCase()
  if (/pre[\s-]*int/.test(name)) return 'preIntermediate'
  if (/inter|upper|advanced|ielts|b1|b2|c1/.test(name)) return 'intermediate'
  if (/starter|kids|beginner|junior|a0/.test(name)) return 'starter'
  return 'elementary'
}
