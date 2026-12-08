import assert from "node:assert/strict";
import { format } from "date-fns";
import {
  countDayLabSchedules,
  findSlotOccupier,
  getCalendarGridDays,
  getDayAllLabsActivity,
  getWeekDays,
  isOwnReservation,
  summarizeLabsForDay,
} from "../src/lib/schedule-overview.ts";

console.log("=================================================");
console.log("AGENDA LAB SCHEDULE OVERVIEW HELPER TEST HARNESS");
console.log("=================================================\n");

const sampleSchedules = [
  {
    id: "s1",
    professorId: "uid-ana",
    professorName: "Prof. Ana Silva",
    laboratory: "LabTec",
    date: "2026-12-08",
    shift: "Matutino",
    classHours: [1, 2],
    hasTv: true,
  },
  {
    id: "s2",
    professorId: "uid-carlos",
    professorName: "Prof. Carlos Lima",
    laboratory: "Manutec",
    date: "2026-12-08",
    shift: "Vespertino",
    classHours: [3],
  },
  {
    id: "s3",
    professorId: "uid-ana",
    professorName: "Prof. Ana Silva",
    laboratory: "Robotica",
    date: "2026-12-09",
    shift: "Noturno",
    classHours: [4, 5],
  },
];

// Test 1: Calendar grid with and without weekends
const dec2026 = new Date(2026, 11, 1);
const fullGrid = getCalendarGridDays(dec2026, false);
const workdaysGrid = getCalendarGridDays(dec2026, true);
assert.equal(fullGrid.length % 7, 0);
assert.equal(workdaysGrid.length % 5, 0);
assert.ok(workdaysGrid.every((d) => d.getDay() !== 0 && d.getDay() !== 6));
console.log("[PASS] Test 1: getCalendarGridDays respects Monday-start & hideWeekends");

// Test 2: Week days helper (weekStartsOn Monday)
const tuesday = new Date(2026, 11, 8);
const fullWeek = getWeekDays(tuesday, false);
const workWeek = getWeekDays(tuesday, true);
assert.equal(format(fullWeek[0], "yyyy-MM-dd"), "2026-12-07");
assert.equal(format(fullWeek[6], "yyyy-MM-dd"), "2026-12-13");
assert.equal(workWeek.length, 5);
assert.equal(format(workWeek[4], "yyyy-MM-dd"), "2026-12-11");
console.log("[PASS] Test 2: getWeekDays calculates Mon-Sun / Mon-Fri boundaries");

// Test 3: Slot occupier & reservation ownership
const occ = findSlotOccupier(sampleSchedules, {
  dateStr: "2026-12-08",
  laboratory: "LabTec",
  shift: "Matutino",
  classHour: 2,
});
assert.equal(occ?.id, "s1");
assert.equal(isOwnReservation(occ, { uid: "uid-ana", role: "professor" }), true);
assert.equal(
  isOwnReservation(occ, { uid: "other", name: "  prof. ana silva ", role: "professor" }),
  true
);
assert.equal(isOwnReservation(occ, { uid: "other", name: "Prof. Joao", role: "professor" }), false);
console.log("[PASS] Test 3: findSlotOccupier & isOwnReservation match accurately");

// Test 4: Day activity across 6 labs
assert.equal(countDayLabSchedules(sampleSchedules, "2026-12-08", "LabTec"), 1);
assert.equal(countDayLabSchedules(sampleSchedules, "2026-12-08", "Robotica"), 0);
const dayActivity = getDayAllLabsActivity(sampleSchedules, "2026-12-08");
assert.equal(dayActivity.totalReservations, 2);
assert.deepEqual(dayActivity.activeLabs, ["LabTec", "Manutec"]);
console.log("[PASS] Test 4: getDayAllLabsActivity aggregates all 6 labs in deterministic order");

// Test 5: 6-lab summary per shift
const summary = summarizeLabsForDay(sampleSchedules, "2026-12-08");
assert.equal(summary.length, 6);
assert.equal(summary[0].laboratory, "LabTec");
assert.equal(summary[0].occupiedSlotsCount, 2);
assert.equal(summary[0].byShift.Matutino, 2);
assert.equal(summary[1].laboratory, "Manutec");
assert.equal(summary[1].byShift.Vespertino, 1);
assert.equal(summary[2].occupiedSlotsCount, 0);
console.log("[PASS] Test 5: summarizeLabsForDay summarizes all 6 labs by shift");

console.log("\nALL 5/5 SCHEDULE OVERVIEW HELPER TESTS PASSED.");
