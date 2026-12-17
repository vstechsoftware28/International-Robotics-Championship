import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_PASSPORT_PHOTO_BYTES,
  STUDENT_FIELD_SCHEMA,
  validateStudentFile
} from "../src/portal/registrationConfig.js";
import { createDemoPortalBackend } from "../src/portal/demoStore.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
}

test("Passport Size Photo schema placement, format/size validation, and 4-student isolation", async () => {
  const ids = STUDENT_FIELD_SCHEMA.map((f) => f.id);
  assert.deepEqual(ids, [
    "fullName",
    "grade",
    "contactNumber",
    "parentName",
    "emailId",
    "passportPhoto",
    "schoolIdPhoto"
  ]);

  const passportField = STUDENT_FIELD_SCHEMA.find((f) => f.id === "passportPhoto");
  const schoolIdField = STUDENT_FIELD_SCHEMA.find((f) => f.id === "schoolIdPhoto");

  assert.equal(passportField.label, "Passport Size Photo (Recent Photograph)");
  assert.equal(passportField.hint, "Please upload your recent passport-size photograph.");
  assert.equal(passportField.maxSizeBytes, 5 * 1024 * 1024);

  // Valid passport formats (JPG, JPEG, PNG <= 5 MB)
  assert.equal(
    validateStudentFile({ name: "stu1.jpg", type: "image/jpeg", size: 102400 }, passportField).ok,
    true
  );
  assert.equal(
    validateStudentFile({ name: "stu2.jpeg", type: "image/jpeg", size: 204800 }, passportField).ok,
    true
  );
  assert.equal(
    validateStudentFile({ name: "stu3.png", type: "image/png", size: 307200 }, passportField).ok,
    true
  );

  // Reject PDF on passport photo while still allowing PDF on School ID Photo
  const pdfPassport = validateStudentFile(
    { name: "doc.pdf", type: "application/pdf", size: 50000 },
    passportField
  );
  assert.equal(pdfPassport.ok, false);
  assert.equal(pdfPassport.reason, "format");

  assert.equal(
    validateStudentFile({ name: "doc.pdf", type: "application/pdf", size: 50000 }, schoolIdField).ok,
    true
  );

  // Reject files > 5 MB on passport photo
  const oversized = validateStudentFile(
    { name: "huge.png", type: "image/png", size: MAX_PASSPORT_PHOTO_BYTES + 1 },
    passportField
  );
  assert.equal(oversized.ok, false);
  assert.equal(oversized.reason, "size");

  // Save demo registration with separate photos for all 4 students
  const storage = createMemoryStorage();
  const demo = createDemoPortalBackend(storage);

  const students = [1, 2, 3, 4].map((num) => ({
    studentIndex: num,
    role: num === 1 ? "Team Leader" : "Member",
    fields: {
      fullName: `Student ${num}`,
      grade: "Grade B (4–6 Standard)",
      contactNumber: `+91 980000000${num}`,
      parentName: `Parent ${num}`,
      emailId: `student${num}@demo.test`,
      passportPhoto: { name: `passport-${num}.jpg`, type: "image/jpeg", size: 40000 + num },
      schoolIdPhoto: { name: `school-id-${num}.pdf`, type: "application/pdf", size: 60000 + num }
    }
  }));

  const res = await demo.submitTeamRegistration({
    schoolName: "Horizon Demo School",
    schoolSource: "other",
    schoolBoard: "CBSE",
    schoolBoardSource: "preset",
    teamName: "Quad Rovers",
    students
  });

  assert.equal(res.ok, true);
  assert.equal(res.team.students.length, 4);
  for (let i = 0; i < 4; i++) {
    const st = res.team.students[i];
    assert.equal(st.passportPhotoDocument.fileName, `passport-${i + 1}.jpg`);
    assert.equal(st.schoolIdDocument.fileName, `school-id-${i + 1}.pdf`);
  }
});
