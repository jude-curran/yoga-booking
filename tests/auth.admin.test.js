import request from "supertest";
import { app } from "../index.js";
import { resetDb, seedMinimal } from "./helpers.js";

describe("Authentication and admin access", () => {
  let data;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    await resetDb();
    data = await seedMinimal();
  });

  test("POST /login succeeds with correct student credentials", async () => {
    const res = await request(app).post("/login").type("form").send({
      email: "student@test.local",
      password: "student123",
    });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/");
    expect(res.headers["set-cookie"]).toBeDefined();
  });

  test("POST /login fails with incorrect password", async () => {
    const res = await request(app).post("/login").type("form").send({
      email: "student@test.local",
      password: "wrongpassword",
    });

    expect(res.status).toBe(401);
    expect(res.text).toMatch(/Invalid email or password/i);
  });

  test("student cannot access /admin", async () => {
    const agent = request.agent(app);

    await agent.post("/login").type("form").send({
      email: "student@test.local",
      password: "student123",
    });

    const res = await agent.get("/admin");

    expect(res.status).toBe(403);
    expect(res.text).toMatch(/Forbidden|permission/i);
  });

  test("instructor can access /admin", async () => {
    const agent = request.agent(app);

    await agent.post("/login").type("form").send({
      email: "instructor@test.local",
      password: "instructor123",
    });

    const res = await agent.get("/admin");

    expect(res.status).toBe(200);
    expect(res.text).toMatch(/Admin Dashboard/i);
  });

  test("booking a course redirects to login if not authenticated", async () => {
    const res = await request(app).post(`/courses/${data.course._id}/book`);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/login");
  });
});