import assert from "node:assert/strict";
import {
  HOLIDAY_HOURS_TEXT_PL,
  HOLIDAY_HOURS_TEXT_RU,
} from "./holidayHoursPushTemplate.js";
import { buildPushMessageHtml } from "./pushMessageFormat.js";

assert.match(HOLIDAY_HOURS_TEXT_RU, /мы работаем/i);
assert.match(HOLIDAY_HOURS_TEXT_RU, /доставка/i);
assert.match(HOLIDAY_HOURS_TEXT_RU, /1\+1=3/);
assert.match(HOLIDAY_HOURS_TEXT_RU, /POD \+ любая жидкость/);
assert.match(HOLIDAY_HOURS_TEXT_PL, /my pracujemy/i);
assert.match(HOLIDAY_HOURS_TEXT_PL, /dostawa/i);
assert.match(HOLIDAY_HOURS_TEXT_PL, /1\+1=3/);
assert.match(HOLIDAY_HOURS_TEXT_PL, /POD \+ dowolny liquid/);

const htmlRu = buildPushMessageHtml({ text: HOLIDAY_HOURS_TEXT_RU });
const htmlPl = buildPushMessageHtml({ text: HOLIDAY_HOURS_TEXT_PL });
assert.ok(htmlRu.length < 1024, "RU caption must fit account mailing");
assert.ok(htmlPl.length < 1024, "PL caption must fit account mailing");

console.log("holidayHoursPushTemplate.test.js ok");
