import { Request, Response } from "express";
import ApartmentsModel from "../models/apartments.model";

// Create an Apartment Controller
export const createApartmentController = async (
  req: Request,
  res: Response,
) => {
  try {
    const lang = req.get("X-Locale");
    const {
      longitude,
      latitude,
      reviews,
      area,
      guestCapacity,
      baths,
      bedrooms,
      price,
      details,
    } = req.body;
    const apartmentDetails = {
      ...details,
      lang: lang?.trim() || "en",
    };
    const newApartment = new ApartmentsModel({
      longitude,
      latitude,
      reviews,
      area,
      guestCapacity,
      baths,
      bedrooms,
      price,
      details: [apartmentDetails],
    });
    await newApartment.save();
    res.status(201).json({
      message: "Apartment created successfully",
      apartment: newApartment,
    });
  } catch (err) {
    console.error("Failed to create apartment:", err);
    res.status(500).json({ message: "Failed to create apartment" });
  }
};

// Get All Apartments Controller
export const getAllApartmentsController = async (
  req: Request,
  res: Response,
) => {
  try {
    const apartments = await ApartmentsModel.find();
    res.status(200).json(apartments);
  } catch (err) {
    console.error("Failed to get apartments:", err);
    res.status(500).json({ message: "Failed to get apartments" });
  }
};

// Get 10 Apartments Controller by Page Number
export const getApartmentsByPageController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { page } = req.query;
    const parsedPage = Number(page);
    const pageNumber =
      Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const limit = 10;
    const skip = (pageNumber - 1) * limit;
    const apartments = await ApartmentsModel.find().skip(skip).limit(limit);
    res.status(200).json(apartments);
  } catch (err) {
    console.error("Failed to get apartments by page:", err);
    res.status(500).json({ message: "Failed to get apartments by page" });
  }
};

// Get Apartment By ID Controller
export const getApartmentByIdController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { id } = req.params;
    const apartment = await ApartmentsModel.findById(id);
    if (!apartment) {
      return res.status(404).json({ message: "Apartment not found" });
    }
    res.status(200).json(apartment);
  } catch (err) {
    console.error("Failed to get apartment:", err);
    res.status(500).json({ message: "Failed to get apartment" });
  }
};

// Get Apartment By Filter Controller
export const getApartmentByFilterController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { minPrice, maxPrice, minArea, maxArea } = req.query;
    const filter: Record<string, Record<string, number>> = {};
    const minPriceNumber = Number(minPrice);
    const maxPriceNumber = Number(maxPrice);
    const minAreaNumber = Number(minArea);
    const maxAreaNumber = Number(maxArea);
    if (minPrice && Number.isFinite(minPriceNumber)) {
      filter.price = { $gte: minPriceNumber };
    }
    if (maxPrice && Number.isFinite(maxPriceNumber)) {
      filter.price = { ...filter.price, $lte: maxPriceNumber };
    }
    if (minArea && Number.isFinite(minAreaNumber)) {
      filter.area = { $gte: minAreaNumber };
    }
    if (maxArea && Number.isFinite(maxAreaNumber)) {
      filter.area = { ...filter.area, $lte: maxAreaNumber };
    }
    const apartments = await ApartmentsModel.find(filter);
    res.status(200).json(apartments);
  } catch (err) {
    console.error("Failed to get apartments by filter:", err);
    res.status(500).json({ message: "Failed to get apartments by filter" });
  }
};

// Delete Apartment Controller
export const deleteApartmentController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { id } = req.params;
    const deletedApartment = await ApartmentsModel.findByIdAndDelete(id);
    if (!deletedApartment) {
      return res.status(404).json({ message: "Apartment not found" });
    }
    res.status(200).json({ message: "Apartment deleted successfully" });
  } catch (err) {
    console.error("Failed to delete apartment:", err);
    res.status(500).json({ message: "Failed to delete apartment" });
  }
};

// Update Apartment Controller
export const updateApartmentController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    const updatedApartment = await ApartmentsModel.findByIdAndUpdate(
      id,
      updateData,
      { new: true },
    );
    if (!updatedApartment) {
      return res.status(404).json({ message: "Apartment not found" });
    }
    res
      .status(200)
      .json({
        message: "Apartment updated successfully",
        apartment: updatedApartment,
      });
  } catch (err) {
    console.error("Failed to update apartment:", err);
    res.status(500).json({ message: "Failed to update apartment" });
  }
};
