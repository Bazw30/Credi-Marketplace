import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  createClient: vi.fn(),
}));

import { validateMarketplaceMedia } from "@/lib/storage/marketplace-media";

function makeFile(name: string, type: string, size = 8): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe("Credi GLB upload validation", () => {
  it("accepts a GLB with the canonical model MIME type", () => {
    expect(() => validateMarketplaceMedia(makeFile("product.glb", "model/gltf-binary"), "model")).not.toThrow();
  });

  it("accepts a GLB when the browser omits its MIME metadata", () => {
    expect(() => validateMarketplaceMedia(makeFile("product.glb", ""), "model")).not.toThrow();
  });

  it("accepts application/octet-stream only when the file extension is GLB", () => {
    expect(() => validateMarketplaceMedia(makeFile("product.glb", "application/octet-stream"), "model")).not.toThrow();
    expect(() => validateMarketplaceMedia(makeFile("product.bin", "application/octet-stream"), "model")).toThrow(/GLB binario/);
  });

  it("rejects unsupported MIME types", () => {
    expect(() => validateMarketplaceMedia(makeFile("product.glb", "video/mp4"), "model")).toThrow(/GLB binario/);
  });

  it("rejects models larger than the 50 MB limit", () => {
    const oversized = {
      name: "large.glb",
      type: "model/gltf-binary",
      size: 50 * 1024 * 1024 + 1,
    } as File;
    expect(() => validateMarketplaceMedia(oversized, "model")).toThrow(/50 MB/);
  });

  it("infers model type when the mixed uploader is used", () => {
    expect(() => validateMarketplaceMedia(makeFile("product.glb", "model/gltf-binary"), "mixed")).not.toThrow();
  });
});
