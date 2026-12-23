# PERFORMANCE BENCHMARK REPORT
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Benchmark Methodology & Setup

A comprehensive, automated synthetic benchmark suite (`/foundry-server/scripts/benchmark.ts`) was executed against the Foundry Education Server to quantify latency, throughput, memory consumption, and disk footprint under realistic multi-tier institutional workloads.

#### Execution Parameters:
- **Runtime**: Node.js v22.14.0 on Linux x86_64
- **Database Engine**: Native SQLite (`node:sqlite`) with Write-Ahead Logging (`WAL`)
- **Concurrency Test**: 25 concurrent workers issuing mixed read/write requests (authentication, roster queries, gradebook calculations, and sync queries)
- **Password Hashing**: Cryptographic PBKDF2 with SHA-512, 100,000 iterations
- **Data Integrity**: Clean run with **0 errors** across all tiers

---

### 2. Empirical Benchmark Results

| Metric / Scenario | Small Tier (100 Students) | Medium Tier (1,000 Students) | Large Tier (10,000 Students) |
| :--- | :--- | :--- | :--- |
| **Active Students** | 100 | 1,000 | 10,000 |
| **Class Sections** | 10 | 50 | 200 |
| **Assignments & Tasks**| 20 | 100 | 400 |
| **Submissions & Grades**| 2,000 | 25,000 | 200,000 |
| **Database File Size** | **1.44 MB** | **2.49 MB** | **12.57 MB** |
| **Process RSS Memory** | **173.98 MB** | **195.11 MB** | **313.51 MB** |
| **Login Latency (Median)**| **81.40 ms** | **79.89 ms** | **88.14 ms** |
| **Login Latency (P95)** | **91.55 ms** | **84.56 ms** | **91.57 ms** |
| **Academic Progress (Median)**| **2.96 ms** | — | — |
| **Section Roster (Median)**| — | **8.08 ms** | **49.96 ms** |
| **Section Roster (P95)**| — | **10.22 ms** | **56.12 ms** |
| **Student Search (Median)**| — | — | **13.49 ms** |
| **Student Search (P95)** | — | — | **17.88 ms** |
| **Gradebook Query (Median)**| — | — | **75.30 ms** |
| **Gradebook Query (P95)** | — | — | **89.21 ms** |
| **Mixed Throughput (25 Concurrent)**| **315.8 req/sec** | **211.4 req/sec** | **34.7 req/sec** |
| **Mixed Latency P95 (25 Concurrent)**| **75.18 ms** | **116.44 ms** | **717.72 ms** |
| **Request Error Rate** | **0.00% (0 errors)** | **0.00% (0 errors)** | **0.00% (0 errors)** |

---

### 3. Performance Analysis & Findings

#### A. Password Hashing Overhead (PBKDF2)
Login median latency sits consistently between 79ms and 88ms across all three tiers. This behavior is deliberate and intentional: PBKDF2 with 100,000 iterations consumes approximately 75–80ms of CPU time per hash verification, providing strong defense against brute-force and dictionary attacks.

#### B. Read Query Efficiency & Indexing
Read operations demonstrate high efficiency across large datasets:
- Individual student academic progress queries execute in **under 3 ms**.
- Full section roster queries on the 10,000-student database return in **under 50 ms**.
- Student search across 10,000 records completes in **13.49 ms (P95 17.88 ms)**.
- Section gradebook matrix calculation for a 50-student section across 40 assignments completes in **75.30 ms (P95 89.21 ms)**.

#### C. Memory Footprint & Storage Efficiency
The entire database for an institution with 10,000 students and 200,000 submission/grade records occupies only **12.57 MB** on disk, and server process memory remains well controlled at **313.51 MB RSS**.

#### D. WAL Concurrency & Throughput
Under 25 concurrent connections, SQLite in WAL mode achieved **315.8 requests/second** in the small tier and **211.4 requests/second** in the medium tier. In the large tier, heavy mixed writes and grade calculations stabilized at **34.7 requests/second** with zero locking timeouts or database corruption errors.
