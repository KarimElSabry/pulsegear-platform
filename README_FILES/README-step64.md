STEP 64: redesign (homepage + shared look) with GSAP animations

BEFORE YOU COPY: run this once in the project folder, or the build fails:
    npm install gsap @gsap/react

WHAT CHANGES
Look (less "generated"):
- Hero: one clear headline ("Running watches from Europe, delivered in Egypt."), no pill label, no SCROLL hint, the three facts as plain lines.
- Headings, labels, buttons and links are in normal case (no ALL CAPS with wide spacing). No arrows glued to links. No fire emoji in the menu.
- Buttons press in slightly when tapped; hover effects only on devices with a mouse.
- The page can no longer scroll sideways (a safety rule on the whole site).
Animations:
- Hero text arrives line by line on load (CSS, so it is smooth while the page loads).
- GSAP ScrollTrigger: each section arrives as you scroll to it, and the cards of a grid come in one after the other.
- GSAP scrub: when you scroll away from the hero, the video moves slower than the page and the text fades (computers and tablets only).
- GSAP SplitText: the words of "Tell us what you want. We source it." rise in one by one.
- Visitors who switched on "reduce motion" get no movement. Without JavaScript everything is simply visible.
Kept: black and red, your font, the video hero, every section, every link, every word except the two headlines above (Arabic added for both).

TEST
1. npx tsc --noEmit ; npx vitest run ; then open the site on a computer AND a phone.
2. Scroll the homepage to the bottom slowly and quickly: every section must appear. Switch to Arabic and do it again.
3. If you do not like the new headline, change it in src/components/home/HeroVideo.tsx and add the Arabic in src/lib/i18n-ar.ts.

TO UNDO: git revert the commit of this step. It is separate from steps 57 to 63.
