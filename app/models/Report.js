import mongoose from "mongoose";

const AssigneeSchema = new mongoose.Schema(
  { id: { type: String, default: "" }, name: { type: String, default: "" } },
  { _id: false }
);

const ProgressSchema = new mongoose.Schema(
  {
    date: String,
    projectId: String,
    projectName: String,
    component: String,
    processStep: String,
    status: String,
    workDone: Number,
    remarks: String,
    nextStep: String,

    // task-assigner fields
    stage: String,
    priority: String,
    startDate: String,
    endDate: String,
    location: String,
    customer: String,
    actionTaken: String,
    pendingPoints: String,
    department: String,
    uploadedBy: String,
    seenByOwner: { type: Boolean, default: false },

    // first assignee, kept for backward compatibility
    owner: String,
    ownerId: String,

    // up to 3 people on one task
    assignees: {
      type: [AssigneeSchema],
      default: [],
      validate: [(v) => v.length <= 3, "A task can have at most 3 assignees"],
    },
  },
  { timestamps: true }
);

ProgressSchema.index({ "assignees.id": 1 });

const Progress =
  mongoose.models.Progress || mongoose.model("Progress", ProgressSchema);

export default Progress;