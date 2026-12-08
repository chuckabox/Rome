<!-- For Claude: judges read this first, often before they open the app. Write it with the write-human skill: the
team's voice, plain and specific, no emoji headings, no badge rows, no "Features" list of bold labels. Fill every
<placeholder>, delete what doesn't apply, and delete these comments. Numbers go through check-claims (CLAUDE.md). -->

<!-- The top image: the main screen at its best moment, cropped wide (about 1600 x 700), from the ui-demo stills.
The real product, never a mock-up or stock art. Alt text says what's on screen. -->
![<Project name>: <what's on screen in this shot>](submission/shots/hero.png)

# <Project name>

<One line: what it does and for whom, as a moment rather than a category. The same line as the Devpost tagline.>

**Try it:** <live url> · **Video:** <YouTube link> · **Devpost:** <project link>

<!-- What judges need to get in: a test login if there is one, and the offline mode if there is one. -->
<No sign-up needed. Without an API key it runs in offline mode, so the demo works either way.>

## What it does

1. <What you do first, and what you see.>
2. <...>
3. <The demo moment: the part to try first.>

<What it doesn't do yet, in one honest line.>

## How it's built

<Two or three lines: the stack, and where the interesting part lives in the code.>

<!-- Optional: the small Mermaid diagram from PLAN.md's "The stack and how it fits together". -->

**The hard bit:** <the problem that took longest, and how we got past it.>

## Run it

<!-- The web template's commands. For hardware or anything else, replace with its own steps. -->

```
npm install
copy .env.example .env    # add ANTHROPIC_API_KEY, or leave it empty for offline mode
npm run dev
```

## Credits

Built by <names> for <hackathon> (<link>). Music, fonts and art are listed in `CREDITS.md`. Licence: <licence>.
