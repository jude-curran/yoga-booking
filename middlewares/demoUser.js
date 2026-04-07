import { UserModel } from "../models/userModel.js";

export const attachDemoUser = async (req, res, next) => {
  try {
    const email = req.cookies.userEmail;

    if (!email) {
      req.user = null;
      res.locals.user = null;
      return next();
    }

    const user = await UserModel.findByEmail(email);

    if (!user) {
      req.user = null;
      res.locals.user = null;
      return next();
    }

    req.user = user;
    res.locals.user = {
      ...user,
      isInstructor: user.role === "instructor",
    };

    next();
  } catch (err) {
    next(err);
  }
};