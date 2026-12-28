import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const modelMock = vi.hoisted(() => ({
  constructor: vi.fn(),
  find: vi.fn(),
  findById: vi.fn(),
  findByIdAndDelete: vi.fn(),
}));

vi.mock("../src/models/apartments.model", () => ({
  default: modelMock.constructor,
}));

// Access rules are covered in auth.test.ts.
vi.mock("../src/middleware/auth", () => ({
  requireStaff: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}));

import apartmentsRouter from "../src/api/routes/apartments.routes";

Object.assign(modelMock.constructor, {
  find: modelMock.find,
  findById: modelMock.findById,
  findByIdAndDelete: modelMock.findByIdAndDelete,
});

modelMock.constructor.mockImplementation(function (data: object) {
  return {
    ...data,
    save: vi.fn().mockResolvedValue(undefined),
  };
});

const app = express();
app.use(express.json());
app.use("/api/apartments", apartmentsRouter);

describe("Apartment router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates an apartment and stores the trimmed locale", async () => {
    modelMock.constructor.mockImplementation(function (data: object) {
      return {
        ...data,
        save: vi.fn().mockResolvedValue(undefined),
      };
    });

    const response = await request(app)
      .post("/api/apartments")
      .set("X-Locale", "  ar  ")
      .send({
        longitude: 31,
        latitude: 30,
        area: 120,
        guestCapacity: 4,
        baths: 2,
        bedrooms: 3,
        price: 250,
        details: {
          lang: "en",
          title: "Apartment",
          address: "Cairo",
        },
      });

    expect(response.status).toBe(201);
    expect(response.body.message).toBe("Apartment created successfully");
    expect(modelMock.constructor).toHaveBeenCalledWith(
      expect.objectContaining({
        details: [expect.objectContaining({ lang: "ar" })],
      }),
    );
  });

  it("lists all apartments", async () => {
    modelMock.find.mockResolvedValue([{ _id: "1", price: 250 }]);

    const response = await request(app).get("/api/apartments");

    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ _id: "1", price: 250 }]);
  });

  it("paginates apartments with 10 items per page", async () => {
    const limit = vi.fn().mockResolvedValue([{ _id: "1" }]);
    const skip = vi.fn().mockReturnValue({ limit });
    modelMock.find.mockReturnValue({ skip });

    const response = await request(app).get("/api/apartments/page?page=2");

    expect(response.status).toBe(200);
    expect(skip).toHaveBeenCalledWith(10);
    expect(limit).toHaveBeenCalledWith(10);
  });

  it("filters apartments by price and area", async () => {
    modelMock.find.mockResolvedValue([{ _id: "1" }]);

    const response = await request(app).get(
      "/api/apartments/filter?minPrice=100&maxPrice=300&minArea=80&maxArea=150",
    );

    expect(response.status).toBe(200);
    expect(modelMock.find).toHaveBeenCalledWith({
      price: { $gte: 100, $lte: 300 },
      area: { $gte: 80, $lte: 150 },
    });
  });

  it("gets an apartment by ID", async () => {
    modelMock.findById.mockResolvedValue({ _id: "1", price: 250 });

    const response = await request(app).get("/api/apartments/1");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ _id: "1", price: 250 });
  });

  it("returns 404 when an apartment ID does not exist", async () => {
    modelMock.findById.mockResolvedValue(null);

    const response = await request(app).get("/api/apartments/missing");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: "Apartment not found" });
  });

  it("deletes an apartment by ID", async () => {
    modelMock.findByIdAndDelete.mockResolvedValue({ _id: "1" });

    const response = await request(app).delete("/api/apartments/1");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: "Apartment deleted successfully",
    });
  });

  it("returns 404 when deleting a missing apartment", async () => {
    modelMock.findByIdAndDelete.mockResolvedValue(null);

    const response = await request(app).delete("/api/apartments/missing");

    expect(response.status).toBe(404);
  });

  it("returns 500 when a database operation fails", async () => {
    modelMock.find.mockRejectedValue(new Error("database unavailable"));

    const response = await request(app).get("/api/apartments");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: "Failed to get apartments" });
  });
});
