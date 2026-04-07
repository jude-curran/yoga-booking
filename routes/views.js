// routes/views.js
import { Router } from "express";
import {
  homePage,
  courseDetailPage,
  postBookCourse,
  postBookSession,
  bookingConfirmationPage,
} from "../controllers/viewsController.js";

import { coursesListPage } from "../controllers/coursesListController.js";
import { UserModel } from "../models/userModel.js";
import { verifyPassword, hashPassword } from "../utils/passwords.js";
import { CourseModel } from "../models/courseModel.js";
import { SessionModel } from "../models/sessionModel.js";
import { BookingModel } from "../models/bookingModel.js";

const router = Router();

// Existing routes
router.get("/", homePage);
router.get("/courses", coursesListPage);
router.get("/courses/:id", courseDetailPage);
router.post("/courses/:id/book", postBookCourse);
router.post("/sessions/:id/book", postBookSession);
router.get("/bookings/:bookingId", bookingConfirmationPage);

// Login page
router.get("/login", (req, res) => {
  res.render("login");
});

// Login form submit
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await UserModel.findByEmail(email);

    if (!user) {
      return res.status(401).render("login", {
        error: "Invalid email or password",
      });
    }

    const passwordOk = verifyPassword(password, user.passwordHash);

    if (!passwordOk) {
      return res.status(401).render("login", {
        error: "Invalid email or password",
      });
    }

    res.cookie("userEmail", user.email, {
      httpOnly: true,
      sameSite: "lax",
    });

    res.redirect("/");
  } catch (err) {
    next(err);
  }
});

// Register page
router.get("/register", (req, res) => {
  res.render("register");
});

// Register form submit
router.post("/register", async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    if (!name || name.trim().length < 2) {
      return res.status(400).render("register", {
        title: "Register",
        error: "Name must be at least 2 characters long.",
        formData: { name, email },
      });
    }

    if (!email || !email.includes("@")) {
      return res.status(400).render("register", {
        title: "Register",
        error: "Please enter a valid email address.",
        formData: { name, email },
      });
    }

    if (!password || password.length < 6) {
      return res.status(400).render("register", {
        title: "Register",
        error: "Password must be at least 6 characters long.",
        formData: { name, email },
      });
    }

    const existingUser = await UserModel.findByEmail(email);

    if (existingUser) {
      return res.status(400).render("register", {
        title: "Register",
        error: "Email already in use.",
        formData: { name, email },
      });
    }

    const newUser = await UserModel.create({
      name,
      email,
      passwordHash: hashPassword(password),
      role: "student",
    });

    res.cookie("userEmail", newUser.email, {
      httpOnly: true,
      sameSite: "lax",
    });

    res.redirect("/");
  } catch (err) {
    next(err);
  }
});
// Logout
router.get("/logout", (req, res) => {
  res.clearCookie("userEmail");
  res.redirect("/");
});

// Admin page
router.get("/admin", (req, res) => {
  if (!req.user) {
    return res.redirect("/login");
  }

  if (req.user.role !== "instructor") {
    return res.status(403).render("error", {
      title: "Forbidden",
      message: "You do not have permission to access the admin page.",
    });
  }

  res.render("admin", {
    title: "Admin Dashboard",
    user: req.user,
  });
});

// Show create course form
router.get("/admin/courses/new", (req, res) => {
  if (!req.user || req.user.role !== "instructor") {
    return res.status(403).render("error", {
      title: "Forbidden",
      message: "Only instructors can create courses.",
    });
  }

  res.render("admin_new_course");
});

// Handle create course
router.post("/admin/courses", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can create courses.",
      });
    }

    const {
      title,
      level,
      type,
      startDate,
      endDate,
      description,
      allowDropIn,
    } = req.body;

    const course = await CourseModel.create({
      title,
      level,
      type,
      startDate,
      endDate,
      description,
      allowDropIn: allowDropIn === "on",
      instructorId: req.user._id,
      sessionIds: [],
    });

    res.redirect(`/courses/${course._id}`);
  } catch (err) {
    next(err);
  }
});

// Show create session form
router.get("/admin/courses/:id/sessions/new", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can create sessions.",
      });
    }

    const course = await CourseModel.findById(req.params.id);

    if (!course) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Course not found",
      });
    }

    res.render("admin_new_session", {
      title: "Create Session",
      course,
    });
  } catch (err) {
    next(err);
  }
});

// Handle create session
router.post("/admin/courses/:id/sessions", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can create sessions.",
      });
    }

    const course = await CourseModel.findById(req.params.id);

    if (!course) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Course not found",
      });
    }

    const { startDateTime, endDateTime, capacity } = req.body;

    if (new Date(startDateTime) >= new Date(endDateTime)) {
      return res.status(400).render("admin_new_session", {
        title: "Create Session",
        course,
        error: "Session start must be before session end.",
        formData: { startDateTime, endDateTime, capacity },
      });
    }

    if (!capacity || Number(capacity) < 1) {
      return res.status(400).render("admin_new_session", {
        title: "Create Session",
        course,
        error: "Capacity must be at least 1.",
        formData: { startDateTime, endDateTime, capacity },
      });
    }

    const session = await SessionModel.create({
      courseId: course._id,
      startDateTime,
      endDateTime,
      capacity: Number(capacity),
      bookedCount: 0,
    });

    const currentSessionIds = course.sessionIds || [];
    await CourseModel.update(course._id, {
      sessionIds: [...currentSessionIds, session._id],
    });

    res.redirect(`/courses/${course._id}`);
  } catch (err) {
    next(err);
  }
});

// Delete course
router.post("/admin/courses/:id/delete", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can delete courses.",
      });
    }

    await CourseModel.update(req.params.id, { deleted: true });

    res.redirect("/courses");
  } catch (err) {
    next(err);
  }
});



// Show edit course form
router.get("/admin/courses/:id/edit", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can edit courses.",
      });
    }

    const course = await CourseModel.findById(req.params.id);

    if (!course || course.deleted) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Course not found",
      });
    }

    res.render("admin_edit_course", { title: "Edit Course", course });
  } catch (err) {
    next(err);
  }
});

// Handle edit course
router.post("/admin/courses/:id/edit", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can edit courses.",
      });
    }

    const {
      title,
      level,
      type,
      startDate,
      endDate,
      description,
      allowDropIn,
    } = req.body;

    if (!title || title.trim().length < 3) {
      return res.status(400).render("admin_edit_course", {
        title: "Edit Course",
        error: "Course title must be at least 3 characters long.",
        course: { _id: req.params.id, title, level, type, startDate, endDate, description, allowDropIn: allowDropIn === "on" },
      });
    }

    if (!description || description.trim().length < 10) {
      return res.status(400).render("admin_edit_course", {
        title: "Edit Course",
        error: "Description must be at least 10 characters long.",
        course: { _id: req.params.id, title, level, type, startDate, endDate, description, allowDropIn: allowDropIn === "on" },
      });
    }

    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res.status(400).render("admin_edit_course", {
        title: "Edit Course",
        error: "Start date must be before end date.",
        course: { _id: req.params.id, title, level, type, startDate, endDate, description, allowDropIn: allowDropIn === "on" },
      });
    }

    await CourseModel.update(req.params.id, {
      title,
      level,
      type,
      startDate,
      endDate,
      description,
      allowDropIn: allowDropIn === "on",
    });

    res.redirect(`/courses/${req.params.id}`);
  } catch (err) {
    next(err);
  }
});


// Delete session
router.post("/admin/sessions/:id/delete", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can delete sessions.",
      });
    }

    const session = await SessionModel.findById(req.params.id);

    if (!session) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Session not found",
      });
    }

    await SessionModel.update(req.params.id, { deleted: true });

    res.redirect(`/courses/${session.courseId}`);
  } catch (err) {
    next(err);
  }
});


// View participants for a course
router.get("/admin/courses/:id/participants", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can view participant lists.",
      });
    }

    const course = await CourseModel.findById(req.params.id);

    if (!course || course.deleted) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Course not found",
      });
    }

    const fullCourseBookings = await BookingModel.listByCourse(course._id);
    const sessions = await SessionModel.listByCourse(course._id);

    const fullCourseParticipants = await Promise.all(
      fullCourseBookings.map(async (booking) => {
        const user = await UserModel.findById(booking.userId);
        return {
          name: user ? user.name : "Unknown user",
          email: user ? user.email : "",
          status: booking.status,
          createdAt: booking.createdAt,
        };
      })
    );

    const sessionGroups = await Promise.all(
      sessions.map(async (session) => {
        const bookings = await BookingModel.listBySession(session._id);

        const participants = await Promise.all(
          bookings.map(async (booking) => {
            const user = await UserModel.findById(booking.userId);
            return {
              name: user ? user.name : "Unknown user",
              email: user ? user.email : "",
              status: booking.status,
              createdAt: booking.createdAt,
            };
          })
        );

        return {
          id: session._id,
          startDateTime: session.startDateTime,
          endDateTime: session.endDateTime,
          participants,
          hasParticipants: participants.length > 0,
        };
      })
    );

    res.render("admin_participants", {
      title: "Participant List",
      course,
      fullCourseParticipants,
      hasFullCourseParticipants: fullCourseParticipants.length > 0,
      sessionGroups,
    });
  } catch (err) {
    next(err);
  }
});


// Admin user management page
router.get("/admin/users", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can manage users.",
      });
    }

    const users = await UserModel.list();

    res.render("admin_users", {
      title: "Manage Users",
      users: users.map((user) => ({
        ...user,
        isStudent: user.role === "student",
        isInstructor: user.role === "instructor",
        isCurrentUser: user._id === req.user._id,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Promote user to organiser/instructor
router.post("/admin/users/:id/promote", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can manage users.",
      });
    }

    await UserModel.update(req.params.id, { role: "instructor" });
    res.redirect("/admin/users");
  } catch (err) {
    next(err);
  }
});

// Demote organiser/instructor to student
router.post("/admin/users/:id/demote", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can manage users.",
      });
    }

    if (req.params.id === req.user._id) {
      return res.status(400).render("error", {
        title: "Invalid action",
        message: "You cannot demote your own account.",
      });
    }

    await UserModel.update(req.params.id, { role: "student" });
    res.redirect("/admin/users");
  } catch (err) {
    next(err);
  }
});

// Delete user
router.post("/admin/users/:id/delete", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can manage users.",
      });
    }

    if (req.params.id === req.user._id) {
      return res.status(400).render("error", {
        title: "Invalid action",
        message: "You cannot delete your own account.",
      });
    }

    await UserModel.delete(req.params.id);
    res.redirect("/admin/users");
  } catch (err) {
    next(err);
  }
});

// Show edit session form
router.get("/admin/sessions/:id/edit", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can edit sessions.",
      });
    }

    const session = await SessionModel.findById(req.params.id);

    if (!session || session.deleted) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Session not found",
      });
    }

    res.render("admin_edit_session", {
      title: "Edit Session",
      session,
    });
  } catch (err) {
    next(err);
  }
});

// Handle edit session
router.post("/admin/sessions/:id/edit", async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "instructor") {
      return res.status(403).render("error", {
        title: "Forbidden",
        message: "Only instructors can edit sessions.",
      });
    }

    const session = await SessionModel.findById(req.params.id);

    if (!session || session.deleted) {
      return res.status(404).render("error", {
        title: "Not found",
        message: "Session not found",
      });
    }

    const { startDateTime, endDateTime, capacity } = req.body;

    if (new Date(startDateTime) >= new Date(endDateTime)) {
      return res.status(400).render("admin_edit_session", {
        title: "Edit Session",
        error: "Session start must be before session end.",
        session: {
          ...session,
          startDateTime,
          endDateTime,
          capacity,
        },
      });
    }

    if (!capacity || Number(capacity) < 1) {
      return res.status(400).render("admin_edit_session", {
        title: "Edit Session",
        error: "Capacity must be at least 1.",
        session: {
          ...session,
          startDateTime,
          endDateTime,
          capacity,
        },
      });
    }

    await SessionModel.update(req.params.id, {
      startDateTime,
      endDateTime,
      capacity: Number(capacity),
    });

    res.redirect(`/courses/${session.courseId}`);
  } catch (err) {
    next(err);
  }
});

export default router;