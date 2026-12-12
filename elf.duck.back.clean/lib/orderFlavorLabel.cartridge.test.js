import assert from "node:assert/strict";
import {
  formatCartridgeBrandLabel,
  formatCartridgeOhmLabel,
  formatCartridgeManagerItemTitle,
  isOrderItemCartridge,
} from "./orderFlavorLabel.js";

const xros = {
  productKey: "xros-cartridge",
  productTitle1: "XROS",
  productTitle2: "CARTRIDGE",
  categoryKey: "cartridges",
};
const oxva = {
  productKey: "cartridge-oxva",
  productTitle1: "OXVA",
  productTitle2: "CARTRIDGE",
  categoryKey: "cartridges",
};
const flavor06 = {
  flavorKey: "cartridge-3ml-0-6-1-szt",
  flavorLabel: "CARTRIDGE 3ML 0.6 1 SZT.",
};

assert.equal(isOrderItemCartridge(xros), true);
assert.equal(formatCartridgeBrandLabel(xros), "XROS");
assert.equal(formatCartridgeBrandLabel(oxva), "OXVA");
assert.equal(formatCartridgeOhmLabel(flavor06), "0.6");
assert.equal(formatCartridgeManagerItemTitle(xros, flavor06), "XROS 0.6");
assert.equal(
  formatCartridgeManagerItemTitle(oxva, {
    flavorKey: "cartridge-3ml-0-8-1-szt",
  }),
  "OXVA 0.8"
);

console.log("orderFlavorLabel.cartridge.test.js: ok");
