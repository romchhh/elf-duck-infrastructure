import assert from "node:assert/strict";
import {
  NY_111_BUTTONS_PL,
  NY_111_BUTTONS_RU,
  NY_111_OFFER_PATH,
  NY_111_STARTAPP,
  NY_111_TEXT_PL,
  NY_111_TEXT_RU,
  buildNyLaunchMessage,
  miniAppButtonUrlForPushButton,
  nyStartParamForPath,
} from "./nyPushMailings.js";
import { buildPushMessageHtml } from "./pushMessageFormat.js";

assert.equal(nyStartParamForPath("/ny-offer/one-plus-one"), NY_111_STARTAPP);
assert.equal(nyStartParamForPath("/ny-offer/pod-liquid"), "nypod");
assert.equal(nyStartParamForPath("/"), "");

assert.equal(
  miniAppButtonUrlForPushButton(NY_111_BUTTONS_RU[0]),
  "https://t.me/elfduck_store_bot?startapp"
);
assert.equal(
  miniAppButtonUrlForPushButton(NY_111_BUTTONS_RU[1]),
  "https://t.me/elfduck_store_bot?startapp=ny111"
);
assert.equal(
  miniAppButtonUrlForPushButton(NY_111_BUTTONS_RU[2]),
  "https://t.me/elfduck_store_bot?startapp=nypod"
);
assert.equal(
  miniAppButtonUrlForPushButton({ path: "/" }),
  "https://t.me/elfduck_store_bot?startapp"
);

assert.equal(NY_111_BUTTONS_RU[1].path, NY_111_OFFER_PATH);
assert.equal(NY_111_BUTTONS_PL[0].kind, "web_app");
assert.match(NY_111_TEXT_RU, /1\+1=3/);
assert.match(NY_111_TEXT_RU, /POD \+ любая жидкость/);
assert.match(NY_111_TEXT_PL, /POD \+ dowolny liquid/);
assert.match(NY_111_TEXT_PL, /w prezencie/);

const htmlRu = buildPushMessageHtml({ text: NY_111_TEXT_RU });
const htmlPl = buildPushMessageHtml({ text: NY_111_TEXT_PL });
assert.ok(htmlRu.length < 1024, "RU caption must fit account mailing");
assert.ok(htmlPl.length < 1024, "PL caption must fit account mailing");

const launch = buildNyLaunchMessage(
  {},
  {
    ru: "https://cdn.example/ny-111-ru.png",
    pl: "https://cdn.example/ny-111-pl.png",
  }
);
assert.equal(launch.photoUrlRu, "https://cdn.example/ny-111-ru.png");
assert.equal(launch.photoUrlPl, "https://cdn.example/ny-111-pl.png");
assert.equal(launch.buttonsRu[0].path, "/");
assert.equal(launch.buttonsRu[2].path, "/ny-offer/pod-liquid");
assert.equal(launch.textPl, NY_111_TEXT_PL);

console.log("nyPushMailings.test.js ok");
