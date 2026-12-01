import { describe, it, expect } from "vitest";
import {
  PositioningUpdateSchema,
  OpportunityCreateSchema,
  OpportunityUpdateSchema,
  CandidateTechnicalDataUpdateSchema,
  ContactUpdateSchema,
} from "../schemas/index.js";

// Fields added after the live session of 2026-11-18 / 2026-12-01, where the
// UI had to be used because the MCP did not expose them.
describe("write fields added from live usage", () => {
  it("positionings accept sale price, cost and sold days", () => {
    const parsed = PositioningUpdateSchema.parse({
      id: "1138",
      averageDailyPriceExcludingTax: 750,
      averageDailyCost: 700,
      numberOfDaysInvoicedOrQuantity: 148,
    });
    expect(parsed).toMatchObject({ averageDailyPriceExcludingTax: 750, averageDailyCost: 700 });
  });

  it("opportunities carry their duration (endDate is ignored by BoondManager)", () => {
    expect(OpportunityCreateSchema.parse({ name: "Besoin", duration: 6 }).duration).toBe(6);
    expect(OpportunityUpdateSchema.parse({ id: "817", duration: 255 }).duration).toBe(255);
  });

  it("caps the technical-data summary at 1 000 characters (BoondManager answers 422 above)", () => {
    expect(() => CandidateTechnicalDataUpdateSchema.parse({ id: "1", summary: "x".repeat(1001) })).toThrow();
    expect(CandidateTechnicalDataUpdateSchema.parse({ id: "1", summary: "x".repeat(1000) }).summary).toHaveLength(1000);
  });

  it("contacts accept a state", () => {
    expect(ContactUpdateSchema.parse({ id: "1924", state: 7 }).state).toBe(7);
  });
});
