import { describe, it, expect, vi, beforeEach } from "vitest";

const { queryMock } = vi.hoisted(() => ({
  queryMock: vi.fn().mockResolvedValue({ rows: [] }),
}));

vi.mock("../src/database/connection.js", () => ({
  pool: { query: queryMock },
}));

import { getProgressByLearner } from "../src/database/queries.js";

describe("getProgressByLearner pagination", () => {
  beforeEach(() => {
    queryMock.mockClear();
  });

  it("applies LIMIT and OFFSET when courseId is absent", async () => {
    await getProgressByLearner("GABC", undefined, 10, 20);
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("DISTINCT ON (course_id)");
    expect(sql).toContain("LIMIT $2 OFFSET $3");
    expect(params).toEqual(["GABC", 10, 20]);
  });

  it("applies LIMIT and OFFSET when courseId is provided", async () => {
    await getProgressByLearner("GABC", "course-1", 5, 15);
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("LIMIT $3 OFFSET $4");
    expect(params).toEqual(["GABC", "course-1", 5, 15]);
  });
});
