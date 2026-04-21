import { hashPassword, verifyPassword } from "@/server/crypto";

describe("password hashing", () => {
  it("verifies a correct password", async () => {
    const hash = await hashPassword("super-secure-password");
    await expect(verifyPassword("super-secure-password", hash)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("super-secure-password");
    await expect(verifyPassword("wrong-password", hash)).resolves.toBe(false);
  });
});
