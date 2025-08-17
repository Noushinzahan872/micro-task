

const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { MongoClient, ServerApiVersion } = require('mongodb');

const port = process.env.PORT || 3000
const app = express()
const admin = require("firebase-admin");

// middleware
app.use(cors())
app.use(express.json());



// Initialize Firebase Admin SDK
const serviceAccount = require("./FIREBASE_SERVICE_ACCOUNT.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// JWT verification middleware
const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).send({ error: true, message: "Unauthorized" });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    console.error("JWT verification failed:", err);
    return res.status(403).send({ error: true, message: "Forbidden" });
  }
};





 const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.yyvxar9.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;


// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();

      const db = client.db("microTaskDB");
     const usersCollection = db.collection("users");
     const tasksCollection = db.collection("tasks");
     const paymentsCollection = db.collection("payments");

    // ✅ Create User API
    app.post('/users', async (req, res) => {
      const user = req.body;
      const existing = await usersCollection.findOne({ email: user.email });
      if (existing) {
        return res.status(400).send({ message: 'User already exists' });
      }
      const result = await usersCollection.insertOne(user);
      res.json({ insertedId: result.insertedId });
      // res.send(result);
    });

   app.get("/users/:email", async (req, res) => {
  const email = req.params.email;
  const user = await usersCollection.findOne({ email });
  res.send(user);
});



app.post('/tasks', async (req, res) => {
  const task = req.body;
  const result = await tasksCollection.insertOne(task);
  res.send(result);
});


app.patch('/users/:email/deduct-coins', async (req, res) => {
  const email = req.params.email;
  const { amount } = req.body;

  const result = await usersCollection.updateOne(
    { email },
    { $inc: { coins: -amount } }
  );

  if (result.modifiedCount === 0) {
    return res.status(400).send({ message: "Failed to deduct coins" });
  }

  res.send({ message: "Coins deducted successfully" });
});


// puschase
// app.post("/payments", async (req, res) => {
//   const payment = req.body;
//   const result = await paymentsCollection.insertOne(payment);
//   res.send(result);
// });

// payment save korar dummy route
app.post("/payments", async (req, res) => {
  const payment = req.body;
  const result = await db.collection("payments").insertOne(payment);

  // Update user coins
  const updateRes = await db.collection("users").updateOne(
    { email: payment.email },
    { $inc: { coins: payment.coins } }
  );

  res.send(result);
});




app.patch("/users/add-coins/:email", async (req, res) => {
  const email = req.params.email;
  const { coins } = req.body;

  const result = await usersCollection.updateOne(
    { email },
    { $inc: { coins: coins } }
  );

  res.send(result);
});



// app.get("/payments/:email", async (req, res) => {
//   const email = req.params.email;
//   const result = await paymentsCollection
//     .find({ buyer_email: email })
//     .sort({ date: -1 })
//     .toArray();
//   res.send(result);
// });

app.get("/payments/:email", async (req, res) => {
  const email = req.params.email;
  const payments = await db.collection("payments")
    .find({ email })
    .sort({ paymentDate: -1 }) // recent first
    .toArray();
  res.send(payments);
});



// home er

app.post('/submissions', async (req, res) => {
  const submission = req.body;

  try {
    const result = await db.collection('submissions').insertOne(submission);
    res.send({ insertedId: result.insertedId, message: 'Submission added successfully' });
  } catch (error) {
    console.error('Error adding submission:', error);
    res.status(500).send({ message: 'Failed to add submission' });
  }
});


app.get('/submissions/buyer/:email', async (req, res) => {
  const email = req.params.email;
  const status = req.query.status || 'pending';

  try {
    const submissions = await db.collection('submissions')
      .find({ buyer_email: email, status })
      .toArray();

    res.send(submissions);
  } catch (error) {
    console.error('Error fetching submissions:', error);
    res.status(500).send({ message: 'Failed to fetch submissions' });
  }
});



// states
app.get("/buyer-stats/:email", async (req, res) => {
  const email = req.params.email;

  const totalTasks = await tasksCollection.countDocuments({ buyer_email: email });

  const tasks = await tasksCollection.find({ buyer_email: email }).toArray();
  const pendingWorkers = tasks.reduce((sum, task) => sum + task.required_workers, 0);

  const payments = await paymentsCollection.find({ email }).toArray();
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);

  res.send({
    totalTasks,
    pendingWorkers,
    totalPaid
  });
});





app.patch('/submissions/:id/approve', async (req, res) => {
  const id = req.params.id;

  // Find submission first
  const submission = await db.collection('submissions').findOne({ _id: new ObjectId(id) });
  if (!submission) return res.status(404).send({ message: 'Submission not found' });

  // Update submission status to "approved"
  const updateResult = await db.collection('submissions').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: 'approved' } }
  );

  if (updateResult.modifiedCount === 0) {
    return res.status(400).send({ message: 'Failed to approve submission' });
  }

  // Add payable_amount coins to the worker user
  await usersCollection.updateOne(
    { email: submission.worker_email },
    { $inc: { coins: submission.payable_amount } }
  );

  res.send({ message: 'Submission approved and coins added to worker' });
});



app.patch('/submissions/:id/reject', async (req, res) => {
  const id = req.params.id;

  // Find submission first
  const submission = await db.collection('submissions').findOne({ _id: new ObjectId(id) });
  if (!submission) return res.status(404).send({ message: 'Submission not found' });

  // Update submission status to "rejected"
  const updateResult = await db.collection('submissions').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: 'rejected' } }
  );

  if (updateResult.modifiedCount === 0) {
    return res.status(400).send({ message: 'Failed to reject submission' });
  }

  // Increase required_workers by 1 for the related task
  await tasksCollection.updateOne(
    { _id: new ObjectId(submission.task_id) },
    { $inc: { required_workers: 1 } }
  );

  res.send({ message: 'Submission rejected and task workers increased' });
});




// my task er

// GET /tasks/buyer/:email
app.get('/tasks/buyer/:email',verifyToken,async (req, res) => {
  const email = req.params.email;
  const tasks = await tasksCollection
    .find({ buyer_email: email })
    .sort({ completion_date: -1 })
    .toArray();
  res.send(tasks);
});



const { ObjectId } = require('mongodb');

app.patch('/tasks/:id', async (req, res) => {
  const id = req.params.id;
  const updates = req.body; // e.g. { task_title: ..., task_detail: ..., submission_info: ... }

  const result = await tasksCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: updates }
  );

  if (result.modifiedCount === 0) {
    return res.status(400).send({ message: 'Failed to update task' });
  }
  res.send({ message: 'Task updated successfully' });
});


app.delete('/tasks/:id', async (req, res) => {
  const id = req.params.id;

  // Find the task first to get required_workers & payable_amount for refund
  const task = await tasksCollection.findOne({ _id: new ObjectId(id) });
  if (!task) return res.status(404).send({ message: 'Task not found' });

  const refundCoins = task.required_workers * task.payable_amount;

  // Delete the task
  const deleteResult = await tasksCollection.deleteOne({ _id: new ObjectId(id) });
  if (deleteResult.deletedCount === 0) {
    return res.status(400).send({ message: 'Failed to delete task' });
  }

  // Refund coins to buyer
  await usersCollection.updateOne(
    { email: task.buyer_email },
    { $inc: { coins: refundCoins } }
  );

  res.send({ message: 'Task deleted and coins refunded', refundCoins });
});






// worker
// 1️⃣ Get Worker Stats (Total, Pending, Earnings)
// app.get('/worker-stats/:email', async (req, res) => {
//   const email = req.params.email;
//   const submissions = await db.collection('submissions').find({ worker_email: email }).toArray();

//   const total = submissions.length;
//   const pending = submissions.filter(s => s.status === 'pending').length;
//   const earnings = submissions
//     .filter(s => s.status === 'approved')
//     .reduce((sum, s) => sum + s.payable_amount, 0);

//   res.send({ total, pending, earnings });
// });

// // 2️⃣ Get Approved Submissions
// app.get('/submissions/approved/:email', async (req, res) => {
//   const email = req.params.email;
//   const approvedSubs = await db.collection('submissions')
//     .find({ worker_email: email, status: 'approved' })
//     .toArray();

//   res.send(approvedSubs);
// });

// // 3️⃣ Get Available Tasks
// app.get('/tasks/available', async (req, res) => {
//   const tasks = await db.collection('tasks')
//     .find({ required_workers: { $gt: 0 } })
//     .sort({ completion_date: 1 })
//     .toArray();

//   res.send(tasks);
// });

// // 4️⃣ Submit a Task
// app.post('/submissions', async (req, res) => {
//   const submission = req.body;
//   const result = await db.collection('submissions').insertOne(submission);

//   // Decrease required_workers for the task
//   await db.collection('tasks').updateOne(
//     { _id: new ObjectId(submission.task_id) },
//     { $inc: { required_workers: -1 } }
//   );

//   res.send({ insertedId: result.insertedId });
// });

// // 5️⃣ Withdraw Request
// app.post('/withdrawals', async (req, res) => {
//   const { worker_email, worker_name, withdrawal_coin, withdrawal_amount, method, account } = req.body;

//   // Check user coins
//   const user = await db.collection('users').findOne({ email: worker_email });
//   if (!user || user.coins < withdrawal_coin) {
//     return res.status(400).send({ message: 'Insufficient coins' });
//   }

//   // Save withdrawal
//   await db.collection('withdrawals').insertOne({
//     worker_email,
//     worker_name,
//     withdrawal_coin,
//     withdrawal_amount,
//     method,
//     account,
//     date: new Date()
//   });

//   // Deduct coins
//   await db.collection('users').updateOne(
//     { email: worker_email },
//     { $inc: { coins: -withdrawal_coin } }
//   );

//   res.send({ message: 'Withdrawal request submitted successfully' });
// });

// // task id

// app.get('/tasks/:id', async (req, res) => {
//   const { id } = req.params;
//   try {
//     const task = await tasksCollection.findOne({ _id: new ObjectId(id) });
//     if (!task) return res.status(404).send({ message: "Task not found" });
//     res.send(task);
//   } catch (error) {
//     console.error("Error fetching task:", error);
//     res.status(500).send({ message: "Failed to fetch task" });
//   }
// });



// GET all available tasks (required_workers > 0)
// app.get('/tasks/available', async (req, res) => {
//   const tasks = await tasksCollection
//     .find({ required_workers: { $gt: 0 } })
//     .sort({ completion_date: -1 })
//     .toArray();
//   res.send(tasks);
// });


// worker

app.get('/tasks/available', async (req, res) => {
  try {
    const tasks = await tasksCollection.aggregate([
      {
        $match: { required_workers: { $gt: 0 } }
      },
      {
        $lookup: {
          from: "users",
          localField: "buyer_email",
          foreignField: "email",
          as: "buyerInfo"
        }
      },
      {
        $addFields: {
          buyer_name: { $arrayElemAt: ["$buyerInfo.name", 0] }
        }
      },
      {
        $project: {
          buyerInfo: 0 // hide the full buyerInfo array
        }
      },
      {
        $sort: { completion_date: -1 }
      }
    ]).toArray();

    res.send(tasks);
  } catch (error) {
    console.error("Error loading tasks with buyer name:", error);
    res.status(500).send({ message: "Failed to load tasks" });
  }
});




// GET task by ID
app.get('/tasks/:id', async (req, res) => {
  const id = req.params.id;
  const task = await tasksCollection.findOne({ _id: new ObjectId(id) });
  res.send(task);
});



// app.post('/submissions', async (req, res) => {
//   const submission = req.body;
//   submission.status = 'pending';
//   submission.submit_date = new Date();

//   const result = await db.collection('submissions').insertOne(submission);

//   // decrease required_workers by 1
//   await tasksCollection.updateOne(
//     { _id: new ObjectId(submission.task_id) },
//     { $inc: { required_workers: -1 } }
//   );

//   res.send({ message: 'Submission successful', insertedId: result.insertedId });
// });



app.post('/submissions', async (req, res) => {
  const submission = req.body;

  try {
    //  Get the buyer's name from users collection
    const buyer = await usersCollection.findOne({ email: submission.buyer_email });
    submission.buyer_name = buyer?.name || "Unknown";

    // Save submission to database
    const result = await db.collection('submissions').insertOne(submission);

    //  Decrease required_workers by 1 for the task
    await tasksCollection.updateOne(
      { _id: new ObjectId(submission.task_id) },
      { $inc: { required_workers: -1 } }
    );

    res.send({ message: 'Submission successful', insertedId: result.insertedId });
  } catch (error) {
    console.error("Error in submission:", error);
    res.status(500).send({ message: 'Failed to submit task' });
  }
});




// My Submissions API (Worker)
app.get("/submissions/worker/:email",verifyToken,async (req, res) => {
  const email = req.params.email;

  try {
    const submissions = await db.collection("submissions")
      .find({ worker_email: email })
      .sort({ submit_date: -1 })
      .toArray();
    res.send(submissions);
  } catch (error) {
    res.status(500).send({ message: "Failed to load submissions" });
  }
});


// 
// 


// withdraw
app.post('/withdrawals', async (req, res) => {
  const {
    worker_email,
    worker_name,
    withdrawal_coin,
    withdrawal_amount,
    payment_system,
    account
  } = req.body;

  // Step 1: Check worker's coin balance
  const user = await db.collection('users').findOne({ email: worker_email });
  if (!user || user.coins < withdrawal_coin) {
    return res.status(400).send({ message: 'Insufficient coins' });
  }

  // Step 2: Save withdrawal request
  await db.collection('withdrawals').insertOne({
    worker_email,
    worker_name,
    withdrawal_coin,
    withdrawal_amount,
    payment_system,
    account,
    withdraw_date: new Date(),
    status: "pending"
  });

  // Step 3: Deduct coins from user
  await db.collection('users').updateOne(
    { email: worker_email },
    { $inc: { coins: -withdrawal_coin } }
  );

  res.send({ message: 'Withdrawal request submitted successfully' });
});



app.get('/worker-stats/:email', async (req, res) => {
  const email = req.params.email;

  try {
    const submissions = await db.collection('submissions').find({ worker_email: email }).toArray();

    const totalSubmissions = submissions.length;
    const pendingSubmissions = submissions.filter(s => s.status === 'pending').length;
    const totalEarnings = submissions
      .filter(s => s.status === 'approved')
      .reduce((sum, s) => sum + s.payable_amount, 0);

    res.send({ totalSubmissions, pendingSubmissions, totalEarnings });
  } catch (error) {
    console.error("Worker stats error:", error);
    res.status(500).send({ message: "Failed to load worker stats" });
  }
});



// admin user
app.get("/users", async (req, res) => {
  try {
    const users = await db.collection("users").find().toArray();
    res.send(users);
  } catch (error) {
    res.status(500).send({ message: "Failed to fetch users" });
  }
});


app.delete("/users/:id", async (req, res) => {
  const id = req.params.id;
  try {
    const result = await db.collection("users").deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return res.status(404).send({ message: "User not found" });
    }
    res.send({ message: "User deleted successfully" });
  } catch (error) {
    res.status(500).send({ message: "Failed to delete user" });
  }
});



app.patch("/users/:id/role", async (req, res) => {
  const id = req.params.id;
  const { role } = req.body;

  try {
    const result = await db.collection("users").updateOne(
      { _id: new ObjectId(id) },
      { $set: { role } }
    );
    if (result.modifiedCount === 0) {
      return res.status(400).send({ message: "Failed to update role" });
    }
    res.send({ message: "Role updated successfully" });
  } catch (error) {
    res.status(500).send({ message: "Failed to update role" });
  }
});



// admin task
// Get all tasks (admin)
app.get("/admin/tasks", async (req, res) => {
  try {
    const tasks = await db.collection("tasks")
      .find()
      .sort({ completion_date: -1 })
      .toArray();
    res.send(tasks);
  } catch (error) {
    res.status(500).send({ message: "Failed to fetch tasks" });
  }
});

// admin stats
app.get('/admin-stats', async (req, res) => {
  try {
    const users = await db.collection('users').find().toArray();

    const totalWorkers = users.filter(u => u.role === 'Worker').length;
    const totalBuyers = users.filter(u => u.role === 'Buyer').length;
    const totalCoins = users.reduce((sum, u) => sum + (u.coins || 0), 0);

    const payments = await db.collection('payments').find().toArray();
    const totalPayments = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

    res.send({ totalWorkers, totalBuyers, totalCoins, totalPayments });
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch admin stats' });
  }
});


app.get('/withdrawals/pending', async (req, res) => {
  const pendingWithdrawals = await db.collection('withdrawals')
    .find({ status: 'pending' })
    .sort({ withdraw_date: -1 })
    .toArray();
  res.send(pendingWithdrawals);
});


app.patch('/withdrawals/:id/approve', async (req, res) => {
  const id = req.params.id;

  const result = await db.collection('withdrawals').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: 'approved' } }
  );

  if (result.modifiedCount === 0) {
    return res.status(400).send({ message: 'Failed to approve withdrawal' });
  }

  res.send({ message: 'Withdrawal approved successfully' });
});


// GET top 6 workers by coin
app.get("/user/top-workers", async (req, res) => {
  try {
    const topWorkers = await usersCollection
      .find({ role: "Worker" })
      .sort({ coins: -1 }) // descending
      .limit(6)
      .toArray();

    res.send(topWorkers);
  } catch (error) {
    res.status(500).send({ message: "Failed to load top workers" });
  }
});






    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);



app.get('/', (req, res) => {
  res.send('Welcome to micro task Server')
})

app.listen(port, () => {
  console.log(`server running at port ${port}`)
})