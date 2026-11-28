import { expect, test, type Page } from "@playwright/test";

const saveSample = async (page: Page) => {
  await page.getByRole("button",{name:"Start sample debrief"}).click();
  await page.getByRole("button",{name:"Use sample recap"}).click();
  const reply = page.getByRole("button",{name:"Use sample reply"});
  await reply.click();
  await reply.click();
  await expect(page.getByRole("heading",{name:"Proposed CRM update"})).toBeVisible();
  await page.getByRole("button",{name:"Confirm and save"}).click();
  await expect(page.getByRole("heading",{name:"Debrief saved"})).toBeVisible();
};

test("complete demo flywheel persists and follows traceable evidence", async ({ page, request }) => {
  await expect((await request.post("/api/reset",{data:{confirm:true}})).ok()).toBeTruthy();
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Good to see you, Arjun."})).toBeVisible();
  await page.getByRole("button",{name:"Briefing"}).first().click();
  await expect(page.getByRole("heading",{name:"Meeting objectives"})).toBeVisible();
  await page.getByRole("button",{name:"Close briefing"}).click();
  await page.getByRole("link",{name:"Debrief a Meeting"}).click();
  await saveSample(page);
  await expect(page.getByRole("heading",{name:"Deal diagnosis"})).toBeVisible();
  await expect(page.getByText("Establish monthly testing volume and calculate cost per test before negotiating a discount.")).toBeVisible();
  await page.getByRole("link",{name:"Open research"}).click();
  await expect(page.getByTestId("evidence-supporting")).toHaveText("5");
  await expect(page.getByText(/Priya · Meridian Bay Hospital/)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("evidence-supporting")).toHaveText("5");
  await page.getByLabel("Representative").selectOption("priya");
  await page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"Voice Agent"}).click();
  await saveSample(page);
  await page.getByRole("link",{name:"Open research"}).click();
  await expect(page.getByTestId("evidence-contradictory")).toHaveText("2");
  await page.getByRole("link",{name:"Answered"}).click();
  await expect(page.getByRole("heading",{name:"Source meeting"})).toBeVisible();
  await expect(page.getByText(/cartridge spending is already budgeted/).first()).toBeVisible();
});

test("mobile navigation, gathering sources and workspace fit", async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Good to see you, Arjun."})).toBeVisible();
  await expect(page.getByRole("navigation",{name:"Mobile navigation"})).toBeVisible();
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("link",{name:"Intelligence"}).click();
  await page.getByRole("button",{name:"Pricing objections"}).click();
  await page.getByLabel("Observation territory").selectOption("Mumbai");
  await page.locator("details.source > summary").first().click();
  await expect(page.getByRole("link",{name:"Source meeting"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("browser starts and releases a simulated microphone and keeps the transcript on reasoning failure", async ({ page, context }) => {
  await context.grantPermissions(["microphone"]);
  const id = "d875841c-295a-4159-8a02-9d70184eb6e0";
  await page.route("**/api/workspace",async route => {
    const res = await route.fetch();
    const initial = await res.json();
    await route.fulfill({json:{...initial,settings:{...initial.settings,mode:"live",speechAvailable:true,reasoningAvailable:true}}});
  });
  await page.route("**/api/sessions",route => route.fulfill({json:{
    id, representative_id:"arjun",mode:"live",scenario:null,language:"hinglish",state:"open",revision:0,draft:null,
    turns:[{id:"hello",role:"assistant",text:"Tell me about your meeting."}],meetingId:null
  }}));
  await page.route("**/api/speak",route => route.fulfill({status:502,json:{error:"Provider offline"}}));
  let transcriptions = 0;
  await page.route("**/api/transcribe",route => {
    transcriptions++;
    expect(route.request().headers()["x-recording-consent"]).toBe("yes");
    expect(route.request().headers()["content-type"]).toContain("audio/");
    expect(route.request().postDataBuffer()!.length).toBeGreaterThan(0);
    return route.fulfill({json:{transcript:"The mock customer asked about installation."}});
  });
  let reasoningCalls = 0;
  await page.route(`**/api/sessions/${id}`,route => {
    if (++reasoningCalls < 2) return route.fulfill({status:502,json:{error:"OpenAI is unavailable.",code:"provider_unavailable"}});
    expect(route.request().postDataJSON()).toMatchObject({text:"The mock customer asked about installation."});
    return route.fulfill({json:{id,representative_id:"arjun",mode:"live",scenario:null,language:"hinglish",state:"open",revision:1,draft:null,
      meetingId:null, turns:[{id:"next",role:"assistant",text:"Which installation dates work for the customer?"}]}});
  });
  await page.addInitScript(() => {
    const native = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    Object.defineProperty(window,"capturedStream",{writable:true,value:null});
    navigator.mediaDevices.getUserMedia = async constraints => {
      const media = await native(constraints);
      Object.assign(window,{capturedStream:media});
      return media;
    };
  });
  await page.goto("/voice");
  await page.getByRole("button",{name:"Start debrief"}).click();
  await expect(page.getByRole("button",{name:"Push to talk"})).toBeDisabled();
  await page.getByText("I consent to record my own recap for transcription.").click();
  await page.getByRole("button",{name:"Push to talk"}).click();
  const stop = page.getByRole("button",{name:/Stop and send/});
  await expect(stop).toBeVisible();
  await expect(stop).toHaveText(/1s/, { timeout: 5000 });
  await stop.click();
  await expect(page.getByRole("alert").filter({hasText:"OpenAI is unavailable."})).toBeVisible();
  await expect(page.getByLabel("Transcript or typed reply")).toHaveValue("The mock customer asked about installation.");
  expect(await page.evaluate(() => (window as Window & {capturedStream?:MediaStream}).capturedStream?.getTracks().every(item => item.readyState === "ended"))).toBe(true);
  await page.getByRole("button",{name:"Retry",exact:true}).click();
  await expect(page.getByText("Which installation dates work for the customer?")).toBeVisible();
  expect(transcriptions).toBe(1);
});


