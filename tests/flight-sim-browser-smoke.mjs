import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

mkdirSync("test-results", { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader"
  ]
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.stack || error.message));

try {
  await page.goto("http://127.0.0.1:8765/flight-sim.html", {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });
  const webglAvailable = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  });
  if (!webglAvailable) throw new Error("Headless Chromium did not expose WebGL.");

  await page.locator("#startButton").click();
  await page.waitForFunction(() => {
    const launch = document.querySelector("#launchScreen");
    const overlay = document.querySelector(".flight-3d-view");
    return launch?.classList.contains("hidden") && overlay;
  }, null, { timeout: 90000 });
  await page.waitForTimeout(1800);

  const mapReady = await page.evaluate(() => ({
    mapCanvas: Boolean(document.querySelector("#map canvas")),
    aircraftCanvas: Boolean(document.querySelector("canvas.flight-3d-view")),
    initialCamera: document.querySelector("#cameraSelect")?.value || null,
    overlayActive: document.querySelector("canvas.flight-3d-view")?.classList.contains("active") || false,
    phase: document.querySelector("#flightPhase")?.textContent || ""
  }));
  if (!mapReady.mapCanvas || !mapReady.aircraftCanvas || !mapReady.overlayActive || mapReady.initialCamera !== "close") {
    throw new Error("Default aircraft view did not start in the visible close-chase camera: " + JSON.stringify(mapReady));
  }
  await page.screenshot({ path: "test-results/default-aircraft-view.png" });

  await page.locator("#flightTab").click();
  const inspectionModes = ["close","far","leftWing","rightWing","tail","nose","overhead","orbit","free"];
  for (const mode of inspectionModes) {
    await page.locator("#cameraSelect").selectOption(mode);
    await page.waitForFunction(
      () => document.querySelector("canvas.flight-3d-view")?.classList.contains("active"),
      null,
      { timeout: 10000 }
    );
    await page.waitForTimeout(90);
    if (mode === "close") await page.screenshot({ path: "test-results/close-chase.png" });
  }
  await page.locator("#cameraSelect").selectOption("cockpit");
  await page.waitForFunction(
    () => document.body.classList.contains("cockpit-active") &&
      document.querySelector("canvas.flight-3d-view")?.classList.contains("active"),
    null,
    { timeout: 10000 }
  );
  await page.waitForTimeout(650);
  await page.screenshot({ path: "test-results/cockpit.png" });
  // Cockpit mode intentionally hides the dock to maximise the view. Exit
  // through the persistent top-bar cockpit toggle, just as a player does.
  await page.locator("#cockpitToggle").click();
  await page.waitForFunction(
    () => !document.querySelector("canvas.flight-3d-view")?.classList.contains("active"),
    null,
    { timeout: 10000 }
  );

  await page.locator("#engineToggle").click();
  await page.waitForTimeout(700);

  const result = await page.evaluate(() => ({
    mapCanvasCount: document.querySelectorAll("#map canvas").length,
    externalCameraActive: document.querySelector("canvas.flight-3d-view")?.classList.contains("active") || false,
    flightPhase: document.querySelector("#flightPhase")?.textContent || "",
    engineLabel: document.querySelector("#engineToggle")?.textContent || "",
    status: document.querySelector("#flightStatusMessage")?.textContent || ""
  }));
  if (!result.mapCanvasCount || result.externalCameraActive) {
    throw new Error("Default world camera did not return to the MapLibre renderer: " + JSON.stringify(result));
  }
  if (pageErrors.length) {
    throw new Error("Browser JavaScript errors:\n" + pageErrors.join("\n\n"));
  }
  process.stdout.write("Flight simulator browser smoke test passed: map boot, renderers, close/cockpit/chase transitions and engine control.\n");
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} finally {
  await browser.close();
}
