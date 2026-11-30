// src/app/blog/training-guide/garmin-official-api-claude-code-dashboard/page.tsx
// Garmin's official Personal API key + Claude Code. Checked against developer.garmin.com on 2026-11-30:
// key creation and the token request are from Garmin's own pages; the data endpoints come from a community tester
// and are marked as such in the article. Not run end to end by us.

import type { Metadata } from 'next'
import Link from 'next/link'
import { articleMetadata } from '@/lib/blog-meta'
import {
  ArticleShell,
  Section,
  P,
  Strong,
  BulletList,
  Callout,
  Steps,
  StatCards,
  CompareTable,
  FaqList,
  PromptBlock,
} from '@/components/blog'

const SLUG = 'training-guide/garmin-official-api-claude-code-dashboard'
const KAILO_URL = 'training-guide/claude-kailo-free-running-coach'

export const metadata: Metadata = articleMetadata(SLUG, {
  keywords: ['Garmin Personal API key', 'Garmin API Claude Code', 'Garmin Connect Developer Program', 'Garmin dashboard Claude', 'Claude Code Garmin', 'Garmin official API', 'مفتاح Garmin API'],
})

const settingsFile = `{
  "permissions": {
    "deny": [
      "Read(./.env.local)",
      "Bash(cat .env.local)",
      "Bash(type .env.local)"
    ]
  }
}`

const mainPrompt = `I want to read my own Garmin data with Garmin's official Personal API
and build a training dashboard from it. Go one step at a time, in plain
English, and stop and wait whenever you need something from me. Create the
folders, files and code yourself.

RULES
- Read-only. Nothing here may change my Garmin account.
- Never ask me to paste my API key in this chat. Never print it, never put it
  in a command, never write it anywhere except .env.local. To check it, only say
  whether it is set.
- Everything stays on my computer. .env.local and data/ go in .gitignore.

STEP 1. PROJECT
Create the folder "garmin-dashboard" in my home folder and work inside it.
Check that Python 3.10+ is installed (help me install it if not). Use only
Python's built-in libraries. Create .env.local containing exactly:
GARMIN_PERSONAL_API_KEY=
and .gitignore containing the lines .env.local and data/
Tell me the full path of .env.local and wait.

STEP 2. TEST THE CONNECTION (after I say I pasted my key and saved)
Write test.py. It must:
1. Read GARMIN_PERSONAL_API_KEY from .env.local.
2. Send POST https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token
   with the header  Authorization: ApiKey <the key>
   The response body is the access token (plain text). It lasts 24 hours and
   cannot be refreshed, so save it in data/token.txt with the time and ask for
   a new one when it is more than 20 hours old.
3. Send GET https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?start=0&limit=5
   with the header  Authorization: Bearer <the token>
4. Print my 5 latest activities: date, type, distance in km.
If the token request fails, tell me in simple words that the key is missing,
mistyped or expired and what to do. Do not go on until this works.

STEP 3. PULL MY DATA (only after step 2 works)
Write pull.py: last 12 months by default, saved as JSON in data/. A second run
must fetch only what is new. Show progress. Known limits of this API:
- A response larger than about 256 KB fails with HTTP 500 and an empty body.
  Ask for 60-day ranges for daily data and 20 activities per page; on a 500,
  halve the range and retry.
- Activities: /activitylist-service/activities/search/activities?start=N&limit=20
- Daily summaries: /usersummary-service/v2/dailysummaries?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
- Sleep: /sleep-service/sleep/dailySleepSummariesByDate?startDate=...&endDate=... (31 days max)
- HRV: /hrv-service/hrv/daily/YYYY-MM-DD/YYYY-MM-DD
- Empty days are normal (watch off, older watch). Skip them, never crash.
- Pause briefly between calls; on 429, 502 or 503 wait a few seconds and retry.
Then tell me how many activities, days and nights came back and the date range.

STEP 4. DASHBOARD
Ask me: my goal (and race date if any), my sports, km or miles, and the one
number I check most. Then write build.py that makes ONE file, dashboard.html,
which opens by double-click with no server (data inside the file, simple SVG
charts): this week vs recent weeks, training load, resting heart rate, HRV and
sleep trends, my longest and biggest sessions. Work on a phone screen too.
Open it for me when it is done.

STEP 5. REFRESH
Make refresh.bat (Windows) or refresh.sh (Mac) that gets a new token, pulls the
new data and rebuilds dashboard.html, and show me how to run it.`

const askPrompts = [
  { label: 'Weekly check', prompt: 'Open data/ and tell me how this week compares with my last 4 weeks: distance, sessions, resting heart rate and sleep. 8 lines maximum, and say clearly if a number is missing.' },
  { label: 'Recovery check', prompt: 'Using my last 21 days of HRV, sleep and resting heart rate in data/, am I recovering well? Be direct and show the numbers you used.' },
  { label: 'After a refresh', prompt: 'I just ran refresh. What changed since last week? Only report what the data shows.' },
]

const faqs = [
  {
    q: 'Does Garmin have an official MCP for Claude?', qAr: 'هل Garmin عندها MCP رسمي لـ Claude؟',
    a: 'No. Garmin only gives you the key and the API. Claude Code connects through a small script it writes for you (this guide). Third-party MCP tools exist, but many of them ask for your Garmin password, which is exactly what the official key lets you avoid.',
    aAr: 'لا. Garmin بتدّيك المفتاح والـ API بس. Claude Code بيتوصل عن طريق سكريبت صغير بيكتبه لك (الطريقة اللي في المقال ده). في أدوات MCP من أطراف تانية، بس كتير منها بيطلب باسورد Garmin بتاعك، واللي المفتاح الرسمي بيخليك تتجنبه.',
  },
  {
    q: 'Can this change or delete anything in my Garmin account?', qAr: 'ممكن ده يغيّر أو يمسح حاجة في حساب Garmin؟',
    a: 'No. The Personal API is read-only. It cannot upload activities, log food or weight, or send workouts to your watch. If the key leaks, someone can read your health data but cannot change your account.',
    aAr: 'لا. الـ Personal API قراءة بس. مينفعش ترفع بيه نشاط ولا تسجل أكل أو وزن ولا تبعت تمرين للساعة. لو المفتاح اتسرّب، حد يقدر يقرأ بياناتك الصحية بس مش يقدر يغيّر حاجة في حسابك.',
  },
  {
    q: 'I lost my key or it stopped working.', qAr: 'ضيّعت المفتاح أو وقف يشتغل.',
    a: 'Garmin shows the key once. Open the Personal API Key page in Garmin Connect, delete the old key, create a new one and paste it into .env.local. The old key stops working the moment you delete it. Keys expire after the period you chose (30 days to a year) and Garmin emails you about a week before.',
    aAr: 'Garmin بتعرض المفتاح مرة واحدة بس. افتح صفحة Personal API Key في Garmin Connect، امسح القديم، اعمل واحد جديد والصقه في .env.local. القديم بيقف في نفس لحظة المسح. المفاتيح بتنتهي بعد المدة اللي اخترتها (من 30 يوم لسنة) و Garmin بتبعتلك إيميل قبلها بأسبوع تقريباً.',
  },
  {
    q: 'The data pull fails with error 500.', qAr: 'سحب البيانات بيفشل بـ error 500.',
    a: 'The request asked for too much at once (responses above roughly 256 KB fail). Tell Claude Code: "the Garmin call returned 500, use smaller date ranges".',
    aAr: 'الطلب كان كبير أوي مرة واحدة (أي رد أكبر من حوالي 256 KB بيفشل). قول لـ Claude Code: "the Garmin call returned 500, use smaller date ranges".',
  },
  {
    q: 'Some nights have no sleep or HRV.', qAr: 'في ليالي مفيهاش نوم أو HRV.',
    a: 'That is normal: the watch was off, or an older watch does not record HRV. The script should skip empty days.',
    aAr: 'ده طبيعي: الساعة كانت مقفولة، أو ساعة قديمة مش بتسجل HRV. السكريبت المفروض يتخطى الأيام الفاضية.',
  },
  {
    q: 'Is it allowed to let an AI look at my Garmin data?', qAr: 'مسموح أخلي AI يشوف بيانات Garmin بتاعتي؟',
    a: 'Read the terms Garmin shows when you create the key. One community report quotes a Garmin clause against building AI models or AI knowledge bases from device data. We could not read the full terms, so we cannot tell you where your use falls. This guide only builds a personal dashboard from your own data with no sharing. If the terms are unclear to you, contact Garmin before you start.',
    aAr: 'اقرا الشروط اللي Garmin بتعرضها وانت بتعمل المفتاح. في تقرير من المجتمع بيقتبس بند من Garmin ضد بناء موديلات AI أو قواعد معرفة AI من بيانات الأجهزة. إحنا مقدرناش نقرا الشروط كاملة، فمش هنقدر نقولك استخدامك بيقع فين. المقال ده بيبني dashboard شخصي بس من بياناتك من غير مشاركة. لو الشروط مش واضحة ليك، كلّم Garmin قبل ما تبدأ.',
  },
  {
    q: 'Do my numbers go to Anthropic?', qAr: 'أرقامي بتروح لـ Anthropic؟',
    a: 'The key never needs to be sent to Claude: the script reads it from your computer. But whatever Claude Code reads or prints in the chat, for example your 5 latest activities or a data file you ask it to open, is sent to Claude to answer you. If you do not want that, ask it only for the dashboard and open dashboard.html yourself.',
    aAr: 'المفتاح مش محتاج يتبعت لـ Claude أبداً: السكريبت بيقراه من جهازك. بس أي حاجة Claude Code بيقراها أو بيطبعها في الشات، زي آخر 5 أنشطة أو ملف داتا تطلب منه يفتحه، بتتبعت لـ Claude عشان يرد عليك. لو مش عايز ده، اطلب منه الـ dashboard بس وافتح dashboard.html بنفسك.',
  },
]

const toc = [
  { id: 'overview', label: 'إيه الجديد' },
  { id: 'requirements', label: 'اللي محتاجه' },
  { id: 'step-key', label: '1. اعمل المفتاح' },
  { id: 'step-safe', label: '2. جهّز الحماية' },
  { id: 'step-run', label: '3. شغّل Claude Code' },
  { id: 'step-daily', label: '4. الاستخدام اليومي' },
  { id: 'safety', label: 'الأمان' },
  { id: 'limits', label: 'الحدود بصراحة' },
  { id: 'compare', label: 'المفتاح الرسمي ولا Kailo؟' },
  { id: 'faq', label: 'FAQ' },
]

export default function GarminOfficialApiPage() {
  return (
    <ArticleShell
      slug={SLUG}
      dek="Garmin بقت تدّي كل مستخدم مفتاح API شخصي من حسابه. من غير باسورد ومن غير مكتبات غير رسمية. هنوريك إزاي تخلي Claude Code يسحب بياناتك بالمفتاح ده ويبني لك dashboard، وإزاي تحافظ على المفتاح."
      toc={toc}
      related={[KAILO_URL, 'training-guide/claude-ai-running-coach-setup', 'training-guide/sleep-recovery']}
      cta={{
        title: 'الداتا من الساعة. والنبض؟',
        body: 'التحليل بيبقى أحسن لما النبض دقيق. شوف الـ chest straps اللي عندنا وبنوصّلها لباب بيتك.',
        href: '/products?category=Heart%20Rate%20Straps',
        label: 'Browse heart rate straps',
      }}
    >
      <Section id="overview" kicker="Garmin Personal API · Claude Code" title="Your Garmin data, the official way" titleAr="إيه الجديد؟">
        <P>
          في أكتوبر 2026 Garmin فتحت برنامج Connect Developer تاني، وفيه مستوى <Strong>Personal</Strong>: بتعمل مفتاح بنفسك من حسابك على Garmin Connect وبتقرا بيه بياناتك إنت بس. مفيش طلب موافقة ومفيش تطبيق تعمله.
        </P>
        <BulletList
          items={[
            <><Strong>رسمي:</Strong> من Garmin نفسها، مش مكتبة غير رسمية بتطلب باسورد حسابك.</>,
            <><Strong>قراءة فقط:</Strong> المفتاح مينفعش يغيّر حاجة في حسابك.</>,
            <><Strong>بيانات كتير:</Strong> الأنشطة، الخطوات، نبض الراحة، الـ stress، الـ Body Battery، النوم، والـ HRV.</>,
            <><Strong>Claude Code بيعمل الشغل:</Strong> بيكتب السكريبت ويسحب الداتا ويبني الـ dashboard، وإنت بس بتلصق المفتاح في ملف.</>,
          ]}
        />
        <StatCards
          items={[
            { value: '0 EGP', label: 'Cost', sub: 'المفتاح مجاني من Garmin', tone: 'green' },
            { value: '~20 min', label: 'Setup', sub: 'لابتوب Mac أو Windows', tone: 'brand' },
            { value: 'Read-only', label: 'Access', sub: 'مفيش تعديل في حسابك', tone: 'accent' },
          ]}
        />
        <Callout tone="warning" title="اقرا ده الأول">
          Garmin ما عندهاش MCP ولا اتصال جاهز بـ Claude. اللي هنعمله هو سكريبت صغير Claude Code بيكتبه. وبنود Garmin اللي بتوافق عليها وانت بتعمل المفتاح هي المرجع: اقراها (شوف سؤال &quot;مسموح أخلي AI يشوف بياناتي؟&quot; تحت).
        </Callout>
        <Callout tone="fact" title="لو مش عايز لابتوب أو terminal">
          الطريق ده محتاج Claude Code على لابتوب. لو عايز الأسهل من الموبايل، شوف{' '}
          <Link href={`/blog/${KAILO_URL}`} className="font-bold text-brand-soft hover:text-white">الـ Level 1 المجاني بـ Kailo</Link>.
        </Callout>
      </Section>

      <Section id="requirements" title="What you need" titleAr="اللي محتاجه">
        <CompareTable
          columns={['What', 'Cost', 'Where']}
          rows={[
            { label: 'Garmin watch', cells: ['متزامنة مع Garmin Connect', 'اللي عندك', 'ساعتك'] },
            { label: 'Garmin Connect account', cells: ['نفس حساب الساعة، بالدخول من الويب', 'Free', 'connect.garmin.com'] },
            { label: 'Claude Code', cells: ['بيشتغل في الـ terminal على Mac أو Windows ويحتاج حساب Claude مدفوع', 'حسب خطتك', 'claude.com/claude-code'] },
            { label: 'Python 3.10+', cells: ['Claude Code بيساعدك تسطّبه لو مش موجود', 'Free', 'python.org'] },
          ]}
        />
      </Section>

      <Section id="step-key" title="Step 1 · Create your key (you do this)" titleAr="الخطوة 1: اعمل المفتاح (إنت بتعملها)">
        <Steps
          steps={[
            { title: 'افتح صفحة المفتاح', body: <>سجّل دخول Garmin Connect من المتصفح وافتح <Strong>connect.garmin.com/app/settings/personalApiToken</Strong>. أو من <Strong>developer.garmin.com/gc-developer-program/overview</Strong> اضغط <Strong>Personal</Strong> ثم <Strong>Set Up Now</Strong>.</> },
            { title: 'Create Key', body: <>اضغط <Strong>Create Key</Strong> واقرا الشروط ووافق عليها.</> },
            { title: 'اختار المدة', body: <>المدد: 30 أو 90 أو 180 يوم أو سنة. المدة الأقصر أأمن، والسنة أريح. بعدين <Strong>Create</Strong>.</>, meta: 'Garmin بتبعت إيميل قبل الانتهاء بأسبوع' },
            { title: 'انسخ المفتاح فوراً', body: <>Garmin بتعرضه <Strong>مرة واحدة بس</Strong>. انسخه وسيب الصفحة مفتوحة لحد ما تلصقه في الخطوة 3. لو ضاع: امسحه واعمل جديد.</> },
          ]}
        />
        <Callout tone="warning" title="المفتاح زي الباسورد">
          اللي معاه المفتاح يقرا بياناتك الصحية. متلصقوش في شات أو بوست أو سكرينشوت أو إيميل.
        </Callout>
      </Section>

      <Section id="step-safe" title="Step 2 · Set up the safety net" titleAr="الخطوة 2: جهّز الحماية قبل ما تلصق المفتاح">
        <P>
          Claude Code ممكن يقرا ملفات الفولدر اللي شغال فيه. فبنقوله من الأول مينفعش يفتح ملف المفتاح. السكريبت بتاعنا هو اللي هيقراه، مش Claude.
        </P>
        <Steps
          steps={[
            { title: 'اعمل فولدر', body: <>اعمل فولدر اسمه <Strong>garmin-dashboard</Strong> في الـ home folder، وافتح terminal جواه.</> },
            { title: 'اعمل مجلد .claude', body: <>جوه الفولدر اعمل مجلد اسمه <Strong>.claude</Strong> وجواه ملف اسمه <Strong>settings.json</Strong> بالمحتوى اللي تحت.</> },
          ]}
        />
        <PromptBlock label="garmin-dashboard/.claude/settings.json" content={settingsFile} variant="terminal" />
        <Callout tone="tip" title="دي حماية مش خزنة">
          القاعدة دي بتمنع Claude Code من فتح الملف مباشرة. مش بتضمن 100% إنه مفيش طريقة تانية، عشان كده القواعد جوه البرومبت (ممنوع يطبع المفتاح) مهمة برضه، وعشان كده المفتاح بيفضل قراءة فقط.
        </Callout>
      </Section>

      <Section id="step-run" title="Step 3 · Run Claude Code" titleAr="الخطوة 3: شغّل Claude Code والصق البرومبت">
        <Steps
          steps={[
            { title: 'شغّل Claude Code', body: <>من الـ terminal جوه فولدر <Strong>garmin-dashboard</Strong> اكتب <Strong>claude</Strong>.</> },
            { title: 'الصق البرومبت', body: <>انسخ البرومبت اللي تحت كله والصقه. Claude هيعمل الفولدر والملفات ويقف ويقولك فين ملف <Strong>.env.local</Strong>.</> },
            { title: 'الصق المفتاح في الملف', body: <>افتح <Strong>.env.local</Strong> بنفسك في أي محرر، والصق المفتاح بعد علامة = من غير مسافات أو علامات تنصيص، واحفظ. وبعدين قول لـ Claude <Strong>done</Strong>.</>, meta: 'مش في الشات!' },
            { title: 'اختبر الاتصال', body: <>Claude هيشغّل <Strong>test.py</Strong> ويطبع آخر 5 أنشطة ليك. لو ظهروا، الاتصال شغال. لو لأ، هيقولك المفتاح ناقص أو متكتب غلط أو منتهي.</>, meta: 'النجاح = آخر 5 أنشطة بتاريخهم' },
            { title: 'اسحب الداتا وابني الـ dashboard', body: <>هيسألك عن هدفك ووحدة القياس، ويسحب آخر 12 شهر، ويبني <Strong>dashboard.html</Strong>. اضغط عليه مرتين يفتح في المتصفح.</> },
          ]}
        />
        <PromptBlock label="Full prompt — copy everything and paste into Claude Code" content={mainPrompt} />
        <Callout tone="fact" title="أقدر أغيّر في البرومبت؟">
          الخطوات اللي بنقول فيها مين بيعمل إيه (إنت بتلصق المفتاح، Claude بيكتب الكود) هي اللي بتخلي الطريقة آمنة. ممكن تغيّر الشكل أو الأرقام اللي في الـ dashboard براحتك، بس سيب قواعد الـ RULES زي ما هي.
        </Callout>
      </Section>

      <Section id="step-daily" title="Step 4 · Day-to-day use" titleAr="الخطوة 4: الاستخدام اليومي">
        <P>
          الـ token بيعيش 24 ساعة بس ومفيش تجديد. عشان كده Claude بيعمل أمر <Strong>refresh</Strong> بيجيب token جديد ويسحب الجديد ويبني الـ dashboard تاني. شغّله كل ما تحب تشوف الجديد: <Strong>refresh.bat</Strong> على Windows أو <Strong>refresh.sh</Strong> على Mac.
        </P>
        <div className="space-y-3">
          {askPrompts.map((w) => (
            <PromptBlock key={w.label} label={w.label} content={w.prompt} />
          ))}
        </div>
      </Section>

      <Section id="safety" title="Keeping it safe" titleAr="الأمان في 6 نقاط">
        <BulletList
          items={[
            <><Strong>المفتاح في .env.local بس.</Strong> مش في الشات، مش في الكود، مش في Git. الـ .gitignore بتاع الخطوة 3 بيمنع رفعه بالغلط.</>,
            <><Strong>اختار مدة أقصر</Strong> لو بتجرّب بس (30 أو 90 يوم).</>,
            <><Strong>لو شكيت إنه اتسرّب:</Strong> امسحه من صفحة Personal API Key فوراً. بيقف في نفس اللحظة.</>,
            <><Strong>متشاركش فولدر garmin-dashboard</Strong> ولا تحطه على Drive أو GitHub، ففيه صحتك وفيه الـ token.</>,
            <><Strong>dashboard.html فيه بياناتك.</Strong> متبعتوش لحد ولا تنشره لو مش عايز الناس تشوف نومك ونبضك.</>,
            <><Strong>اقرا شروط Garmin</Strong> اللي بتوافق عليها وانت بتعمل المفتاح.</>,
          ]}
        />
      </Section>

      <Section id="limits" title="The honest limits" titleAr="الحدود بصراحة">
        <BulletList
          items={[
            <><Strong>قراءة فقط.</Strong> مينفعش ترفع نشاط ولا تبعت تمرين للساعة ولا تسجّل أكل أو وزن.</>,
            <><Strong>مفيش VO2 max history ولا training status ولا race predictions</Strong> في اللي بلغ عنه مجرّبين المجتمع. لو محتاجهم، الأرقام دي مش هتظهر في الـ dashboard.</>,
            <><Strong>الـ token 24 ساعة</Strong> ومفيش تجديد: كل refresh بيجيب واحد جديد.</>,
            <><Strong>الرد الكبير بيفشل:</Strong> أي رد أكبر من حوالي 256 KB بيرجع error 500، فالسحب بيتم على دفعات صغيرة.</>,
            <><Strong>أسماء الـ endpoints جاية من مجرّب في المجتمع</Strong> مش من صفحة Garmin الرسمية. صفحة Garmin الرسمية بتؤكد المفتاح وطلب الـ token. لو Garmin غيّرت حاجة، Claude Code بيقدر يصلّح السكريبت من رسالة الخطأ.</>,
            <><Strong>المقال ده اتراجع في 30 نوفمبر 2026.</Strong> البرنامج لسه جديد وممكن يتغير.</>,
          ]}
        />
      </Section>

      <Section id="compare" title="Official key or Kailo?" titleAr="المفتاح الرسمي ولا Kailo؟">
        <CompareTable
          columns={['Garmin official key + Claude Code', 'Kailo (free)']}
          highlightColumn={0}
          rows={[
            { label: 'Cost', cells: ['0 + حساب Claude لـ Claude Code', '0'] },
            { label: 'Setup', cells: ['حوالي 20 دقيقة وterminal', '10 دقايق من الموبايل'] },
            { label: 'Who sees your Garmin login', cells: ['محدش: المفتاح بس', 'Kailo (لو عملت Garmin unlock للنوم والـ HRV)'] },
            { label: 'History', cells: ['كل تاريخ الحساب', '6 أسابيع في المجاني'] },
            { label: 'Sleep / HRV', cells: ['نعم', 'بعد Garmin unlock'] },
            { label: 'Watches', cells: ['Garmin بس', 'Garmin, Wahoo, Apple Health'] },
            { label: 'Needs a laptop', cells: ['أيوه', 'لا'] },
            { label: 'Best for', cells: ['تاريخ كامل وخصوصية أعلى', 'أول مرة وأسهل طريق'] },
          ]}
        />
        <Callout tone="tip" title="قرارنا">
          لو ساعتك Garmin وعندك لابتوب وعايز تاريخك كله من غير ما تدي حد باسورد: المفتاح الرسمي. لو عايز أسهل حاجة من الموبايل: Kailo.
        </Callout>
      </Section>

      <FaqList items={faqs} />
    </ArticleShell>
  )
}
