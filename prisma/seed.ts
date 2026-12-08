import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { evaluateCandidateMatch } from "../src/server/modules/matching/matching.engine";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Seed script must NEVER be executed in production.");
  }

  console.log("Seeding development database for Lost & Found Detective...");

  // 1. Categories
  const categories = [
    { slug: "electronics", name: "Electronics & Laptops", icon: "Laptop", sortOrder: 1 },
    { slug: "wallets-ids", name: "Wallets, Keys & IDs", icon: "Wallet", sortOrder: 2 },
    { slug: "bags-luggage", name: "Bags & Backpacks", icon: "Briefcase", sortOrder: 3 },
    { slug: "jewelry-watches", name: "Jewelry & Watches", icon: "Watch", sortOrder: 4 },
    { slug: "documents", name: "Documents & Books", icon: "FileText", sortOrder: 5 },
    { slug: "other", name: "Other Personal Items", icon: "Package", sortOrder: 6 },
  ];

  for (const cat of categories) {
    await prisma.itemCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, icon: cat.icon, sortOrder: cat.sortOrder },
      create: cat,
    });
  }

  const electronics = await prisma.itemCategory.findUniqueOrThrow({ where: { slug: "electronics" } });
  const wallets = await prisma.itemCategory.findUniqueOrThrow({ where: { slug: "wallets-ids" } });
  const bags = await prisma.itemCategory.findUniqueOrThrow({ where: { slug: "bags-luggage" } });

  // 2. Demo Users (Argon2id hashed)
  const demoPasswordHash = await argon2.hash("DetectiveDemo2026!", {
    type: argon2.argon2id,
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@lostfound.local" },
    update: {},
    create: {
      email: "admin@lostfound.local",
      name: "System Administrator",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: new Date(),
      passwordHash: demoPasswordHash,
      profile: { create: { city: "Seattle, WA" } },
    },
  });

  const ownerUser = await prisma.user.upsert({
    where: { email: "alex.owner@lostfound.local" },
    update: {},
    create: {
      email: "alex.owner@lostfound.local",
      name: "Alex Rivera",
      role: "USER",
      status: "ACTIVE",
      emailVerified: new Date(),
      passwordHash: demoPasswordHash,
      profile: { create: { city: "Seattle, WA" } },
    },
  });

  const finderUser = await prisma.user.upsert({
    where: { email: "sam.finder@lostfound.local" },
    update: {},
    create: {
      email: "sam.finder@lostfound.local",
      name: "Samira Chen",
      role: "USER",
      status: "ACTIVE",
      emailVerified: new Date(),
      passwordHash: demoPasswordHash,
      profile: { create: { city: "Seattle, WA" } },
    },
  });

  // Clear previous seed items before re-seeding
  await prisma.item.deleteMany({ where: { isSeedData: true } });

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000);

  // Scenario 1: Lost & Found Laptop
  const lostLaptop = await prisma.item.create({
    data: {
      ownerId: ownerUser.id,
      itemType: "LOST",
      categoryId: electronics.id,
      title: "Apple MacBook Pro 14-inch Space Black",
      description:
        "Lost my 14-inch MacBook Pro in a dark gray felt sleeve near Westlake Transit Station.",
      privateDetails: "Serial ends in 9K4Q. Lock screen shows a snowy mountain peak.",
      brand: "Apple",
      model: "MacBook Pro 14",
      color: "Black",
      distinguishingFeatures: "Small scuff near USB-C port on left side",
      eventAt: hoursAgo(26),
      locationDescription: "Westlake Link Light Rail Station, Seattle, WA",
      latitude: 47.6114,
      longitude: -122.3375,
      rewardAmount: 150,
      isSeedData: true,
    },
  });

  const foundLaptop = await prisma.item.create({
    data: {
      ownerId: finderUser.id,
      itemType: "FOUND",
      categoryId: electronics.id,
      title: "Space Black MacBook Pro 14 in gray sleeve",
      description:
        "Found a 14-inch Apple laptop inside a charcoal felt sleeve on a bench at Westlake Station.",
      privateDetails: "Serial ends in 9K4Q. Wallpaper is a snow-capped mountain.",
      brand: "Apple",
      model: "MacBook Pro 14",
      color: "Black",
      distinguishingFeatures: "Minor scratch next to left Thunderbolt port",
      eventAt: hoursAgo(24),
      locationDescription: "Westlake Transit Mezzanine, Seattle, WA",
      latitude: 47.6118,
      longitude: -122.3369,
      storageInfo: "Held safely at Sound Transit Lost & Found Desk",
      isSeedData: true,
    },
  });

  // Scenario 2: Lost & Found Wallet
  const lostWallet = await prisma.item.create({
    data: {
      ownerId: ownerUser.id,
      itemType: "LOST",
      categoryId: wallets.id,
      title: "Bellroy Slim Leather Wallet Brown",
      description:
        "Dropped my brown leather bifold wallet near Pike Place Market coffee shop.",
      privateDetails: "Contains ORCA transit card and university alumni card.",
      brand: "Bellroy",
      model: "Hide & Seek",
      color: "Brown",
      eventAt: hoursAgo(18),
      locationDescription: "Pike Place Market, Seattle, WA",
      latitude: 47.6097,
      longitude: -122.3422,
      isSeedData: true,
    },
  });

  const foundWallet = await prisma.item.create({
    data: {
      ownerId: finderUser.id,
      itemType: "FOUND",
      categoryId: wallets.id,
      title: "Brown Leather Bellroy Wallet",
      description:
        "Found a slim brown leather wallet on the sidewalk outside a cafe near Pike Place.",
      privateDetails: "Has an ORCA card and an alumni ID inside.",
      brand: "Bellroy",
      model: "Hide & Seek",
      color: "Brown",
      eventAt: hoursAgo(17),
      locationDescription: "1st Ave & Pike St, Seattle, WA",
      latitude: 47.6094,
      longitude: -122.3405,
      storageInfo: "With finder; ready for verified handover",
      isSeedData: true,
    },
  });

  // Scenario 3: Lost & Found Backpack
  const lostBackpack = await prisma.item.create({
    data: {
      ownerId: ownerUser.id,
      itemType: "LOST",
      categoryId: bags.id,
      title: "Peak Design Everyday Backpack 20L Charcoal",
      description:
        "Left my charcoal Peak Design camera backpack on a bench at Olympic Sculpture Park.",
      privateDetails: "Front pocket has a red microfiber cloth and 67mm lens cap.",
      brand: "Peak Design",
      model: "Everyday Backpack 20L",
      color: "Charcoal",
      eventAt: hoursAgo(12),
      locationDescription: "Olympic Sculpture Park, Seattle, WA",
      latitude: 47.6166,
      longitude: -122.3553,
      isSeedData: true,
    },
  });

  const foundBackpack = await prisma.item.create({
    data: {
      ownerId: finderUser.id,
      itemType: "FOUND",
      categoryId: bags.id,
      title: "Peak Design 20L Charcoal Camera Backpack",
      description:
        "Found a dark gray Peak Design backpack near the waterfront trail bench.",
      privateDetails: "Contains a red lens cloth and 67mm lens cap.",
      brand: "Peak Design",
      model: "Everyday Backpack 20L",
      color: "Charcoal",
      eventAt: hoursAgo(10),
      locationDescription: "Myrtle Edwards Waterfront Trail, Seattle, WA",
      latitude: 47.6181,
      longitude: -122.3585,
      isSeedData: true,
    },
  });

  // Create initial deterministic matches for demo pairs
  const pairs = [
    [lostLaptop, foundLaptop],
    [lostWallet, foundWallet],
    [lostBackpack, foundBackpack],
  ];

  for (const [lost, found] of pairs) {
    const computed = evaluateCandidateMatch(
      {
        ...lost,
        itemType: "LOST",
        embedding: null,
        imageVisualSummaries: [],
        imageEmbeddings: [],
        extraAttributes: [],
      },
      {
        ...found,
        itemType: "FOUND",
        embedding: null,
        imageVisualSummaries: [],
        imageEmbeddings: [],
        extraAttributes: [],
      }
    );

    await prisma.match.create({
      data: {
        lostItemId: lost.id,
        foundItemId: found.id,
        confidenceScore: computed.confidenceScore,
        imageSimilarity: computed.signals.imageSimilarity,
        descriptionSimilarity: computed.signals.descriptionSimilarity,
        attributeSimilarity: computed.signals.attributeSimilarity,
        locationSimilarity: computed.signals.locationSimilarity,
        timeSimilarity: computed.signals.timeSimilarity,
        explanation: computed.deterministicExplanation,
        categoryTier: computed.categoryTier,
        status: "POTENTIAL",
      },
    });
  }

  console.log(
    `Seed complete! Created admin (${admin.email}), owner (${ownerUser.email}), finder (${finderUser.email}), and 6 demo items.`
  );
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
