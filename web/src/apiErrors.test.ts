import { describe, expect, it } from "vite-plus/test";
import { ApiError, parseErrorBody } from "./api.ts";

describe("API error bodies", () => {
  it("reads a plan_required refusal with its handler location", () => {
    const details = parseErrorBody({
      error: "Gateway events need Starter, Pro, Ultra or Max",
      code: "plan_required",
      plan: "starter",
      location: { handler: 2 },
    });
    expect(details).toEqual({
      message: "Gateway events need Starter, Pro, Ultra or Max",
      code: "plan_required",
      plan: "starter",
      location: { handler: 2 },
    });
    const { message, ...rest } = details;
    const error = new ApiError(402, message ?? "", rest);
    expect(error.planRequired).toBe(true);
    expect(error.location).toEqual({ handler: 2 });
  });

  it("ignores unknown plans and non-JSON-object bodies", () => {
    expect(parseErrorBody({ error: "nope", plan: "platinum" }).plan).toBeUndefined();
    expect(parseErrorBody("not an object")).toEqual({});
    expect(new ApiError(400, "bad").planRequired).toBe(false);
  });
});
