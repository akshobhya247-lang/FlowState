"""
FlowState Mini-AI Trainer (Multi-Head Neural Intent + Route Classifier + Duration Predictor)
Trains a compact (<130 KB), local-first model that understands multi-clause prompts,
chooses the right FlowState destination (Calendar, Study Plan/Project, Habit, Deadline, Focus, etc.),
and exports weights to FlowState/js/ai-model-weights.js.
"""

import json
import math
import os
import random
import re
import numpy as np

SEED = 42
random.seed(SEED)
np.random.seed(SEED)

INTENTS = [
    "create_task",
    "complete_task",
    "schedule_plan",
    "start_focus",
    "start_meditate",
    "habit_manage",
    "goal_manage",
    "navigate_view",
    "adjust_energy",
    "recommend_next",
    "manage_items",
]

ROUTES = [
    "single_task",
    "study_plan",
    "calendar_block",
    "deadline_exam",
    "habit_routine",
    "goal_project",
    "app_action",
]

# (example_text, intent, route)
RAW_LABELED = [
    # Study Plans & Multi-day Subject Blocks
    ("add physics as subject in my plan to study it for 4 hr a day from today to every monday tue wed", "create_task", "study_plan"),
    ("add chemistry subject to my plan study 2h every mon wed fri", "create_task", "study_plan"),
    ("create study plan for mathematics 3 hours on tuesday and thursday", "create_task", "study_plan"),
    ("put biology as a subject in my schedule 1.5h daily", "create_task", "study_plan"),
    ("add algorithms course study block every weekday morning 2h", "create_task", "study_plan"),
    ("study organic chemistry 2h every monday tuesday wednesday", "create_task", "study_plan"),
    ("add machine learning subject in my plan 1h every day", "create_task", "study_plan"),

    # Calendar Time-Blocks (specific time / recurring slots)
    ("schedule team sync tomorrow at 2pm 45m", "create_task", "calendar_block"),
    ("put gym workout on calendar every mon wed fri at 7am 1h", "create_task", "calendar_block"),
    ("block 2 hours for deep coding tomorrow morning at 9am", "create_task", "calendar_block"),
    ("add dentist appointment friday 11am 30m", "create_task", "calendar_block"),
    ("schedule call with alex at 4pm today 30m", "create_task", "calendar_block"),
    ("put piano practice every tuesday and thursday at 6pm 45m", "create_task", "calendar_block"),

    # Deadlines & Exams
    ("add assignment history essay due tomorrow 90m", "create_task", "deadline_exam"),
    ("prepare biology exam due next friday 2h !high", "create_task", "deadline_exam"),
    ("submit project proposal by friday 5pm !urgent", "create_task", "deadline_exam"),
    ("add midterm math test due in 3 days", "create_task", "deadline_exam"),
    ("physics lab report deadline monday 6pm 1h", "create_task", "deadline_exam"),
    ("finish ethics paper due tonight !urgent", "create_task", "deadline_exam"),

    # Single Tasks
    ("add task review pull requests 30m", "create_task", "single_task"),
    ("remind me to email professor", "create_task", "single_task"),
    ("todo pay electricity bill 10m", "create_task", "single_task"),
    ("add grocery shopping to my list 40m", "create_task", "single_task"),
    ("make a task clean workspace 20m", "create_task", "single_task"),
    ("quick add buy coffee beans", "create_task", "single_task"),
    ("add reading notes #study 25m", "create_task", "single_task"),
    ("create task refactor scheduler module 1h", "create_task", "single_task"),
    ("write unit tests 45m", "create_task", "single_task"),

    # Complete Task
    ("mark ethics essay done", "complete_task", "app_action"),
    ("complete demo deck task", "complete_task", "app_action"),
    ("finish triage async messages", "complete_task", "app_action"),
    ("check off architecture spec", "complete_task", "app_action"),
    ("i finished the calculus problem set", "complete_task", "app_action"),
    ("done with grocery run", "complete_task", "app_action"),
    ("mark my first task complete", "complete_task", "app_action"),
    ("tick off email professor", "complete_task", "app_action"),

    # Schedule / Auto-Plan
    ("plan my day automatically", "schedule_plan", "app_action"),
    ("draft my day", "schedule_plan", "app_action"),
    ("auto schedule my unscheduled tasks", "schedule_plan", "app_action"),
    ("organize my timeline for today", "schedule_plan", "app_action"),
    ("spread out my overloaded day", "schedule_plan", "app_action"),
    ("too much today spread tasks to tomorrow", "schedule_plan", "app_action"),
    ("undo last schedule change", "schedule_plan", "app_action"),
    ("revert auto schedule", "schedule_plan", "app_action"),
    ("auto timeblock my day", "schedule_plan", "app_action"),

    # Focus / Pomodoro
    ("start focus session", "start_focus", "app_action"),
    ("start deep work session", "start_focus", "app_action"),
    ("begin pomodoro timer 25m", "start_focus", "app_action"),
    ("start deep work 50m", "start_focus", "app_action"),
    ("focus on ethics essay", "start_focus", "app_action"),
    ("launch timer for architecture spec", "start_focus", "app_action"),
    ("start stopwatch flowmodoro", "start_focus", "app_action"),
    ("turn on focus rain sound", "start_focus", "app_action"),

    # Meditate
    ("meditate for 5 minutes", "start_meditate", "app_action"),
    ("start 2 min breathing reset", "start_meditate", "app_action"),
    ("i feel stressed need to calm down", "start_meditate", "app_action"),
    ("deep recharge meditation 10m", "start_meditate", "app_action"),
    ("restore my energy with mindfulness", "start_meditate", "app_action"),
    ("guided breathing session", "start_meditate", "app_action"),
    ("feeling overwhelmed need a quick reset", "start_meditate", "app_action"),

    # Habits
    ("check in morning intention habit", "habit_manage", "habit_routine"),
    ("mark hydration habit done", "habit_manage", "habit_routine"),
    ("create habit read 20m every morning", "habit_manage", "habit_routine"),
    ("create a habit drink water daily", "habit_manage", "habit_routine"),
    ("add daily habit stretch 10m at 8am", "habit_manage", "habit_routine"),
    ("new habit meditation before bed 15m", "habit_manage", "habit_routine"),
    ("track new habit practice guitar 30m", "habit_manage", "habit_routine"),
    ("open my habits tracker", "habit_manage", "habit_routine"),

    # Goals & Projects
    ("create goal master machine learning", "goal_manage", "goal_project"),
    ("add new goal run a half marathon", "goal_manage", "goal_project"),
    ("new project mobile app launch", "goal_manage", "goal_project"),
    ("create project q1 marketing sprint", "goal_manage", "goal_project"),
    ("open goals and projects", "goal_manage", "goal_project"),
    ("create shared project with maya", "goal_manage", "goal_project"),

    # Navigation
    ("show my deadlines", "navigate_view", "app_action"),
    ("open calendar view", "navigate_view", "app_action"),
    ("switch to week calendar", "navigate_view", "app_action"),
    ("show productivity stats and analytics", "navigate_view", "app_action"),
    ("open weekly recap", "navigate_view", "app_action"),
    ("review my backlog", "navigate_view", "app_action"),
    ("go back home", "navigate_view", "app_action"),
    ("open settings", "navigate_view", "app_action"),

    # Adjust Energy / Mode / Theme
    ("switch to dark mode", "adjust_energy", "app_action"),
    ("enable light mode", "adjust_energy", "app_action"),
    ("set daily energy capacity to 6 hours", "adjust_energy", "app_action"),
    ("change daily capacity 10 hours", "adjust_energy", "app_action"),
    ("switch to guided mode", "adjust_energy", "app_action"),
    ("load student blueprint", "adjust_energy", "app_action"),

    # Recommendations
    ("what should i do next", "recommend_next", "app_action"),
    ("what task should i work on now", "recommend_next", "app_action"),
    ("am i overloaded today", "recommend_next", "app_action"),
    ("how is my life energy looking", "recommend_next", "app_action"),
    ("give me productivity advice", "recommend_next", "app_action"),
    ("help me prioritize", "recommend_next", "app_action"),

    # Manage / Edit / Delete / Reschedule / Subtasks / Timer Control / Export
    ("delete all physics tasks", "manage_items", "app_action"),
    ("remove task lab notes", "manage_items", "app_action"),
    ("clear completed tasks", "manage_items", "app_action"),
    ("reschedule demo deck to tomorrow 3pm", "manage_items", "app_action"),
    ("move ethics essay to friday 10am", "manage_items", "app_action"),
    ("lock architecture spec session", "manage_items", "app_action"),
    ("add subtask outline slides to demo deck", "manage_items", "app_action"),
    ("pause focus timer", "manage_items", "app_action"),
    ("complete focus session now", "manage_items", "app_action"),
    ("stop meditation", "manage_items", "app_action"),
    ("export json backup", "manage_items", "app_action"),
    ("reset workspace fresh", "manage_items", "app_action"),
    ("set quiet hours 10pm to 7am", "manage_items", "app_action"),
]

SYNONYM_SWAPS = [
    ("task", ["todo", "item"]),
    ("add", ["create", "make", "put"]),
    ("start", ["begin", "launch", "open"]),
    ("show", ["open", "view", "check"]),
    ("mark", ["set", "tick"]),
    ("subject", ["course", "topic"]),
]


def tokenize_features(text):
    clean = re.sub(r"[^a-z0-9\s!#]", " ", text.lower()).strip()
    words = [w for w in clean.split() if w]
    feats = []
    for w in words:
        feats.append(f"w:{w}")
        if len(w) >= 3:
            padded = f"<{w}>"
            for i in range(len(padded) - 2):
                feats.append(f"c:{padded[i:i+3]}")
    for i in range(len(words) - 1):
        feats.append(f"b:{words[i]}_{words[i+1]}")
    return feats


def build_dataset():
    by_intent = {i: [] for i in INTENTS}
    for text, intent, route in RAW_LABELED:
        by_intent[intent].append((text, intent, route))
        for src, alts in SYNONYM_SWAPS:
            if re.search(rf"\b{src}\b", text):
                alt = random.choice(alts)
                aug = re.sub(rf"\b{src}\b", alt, text, count=1)
                by_intent[intent].append((aug, intent, route))

    # Balance classes so majority intents (like create_task) don't overpower habit/goal/manage
    target_n = max(len(v) for v in by_intent.values())
    data = []
    for intent, rows in by_intent.items():
        balanced = list(rows)
        while len(balanced) < target_n:
            balanced.append(random.choice(rows))
        data.extend(balanced[:target_n])
    random.shuffle(data)
    return data


def train_multihead_mlp(dataset):
    split = int(len(dataset) * 0.85)
    train_data = dataset[:split]
    val_data = dataset[split:]

    counts = {}
    for text, _, _ in train_data:
        for f in set(tokenize_features(text)):
            counts[f] = counts.get(f, 0) + 1

    vocab_items = sorted(
        [(f, c) for f, c in counts.items() if c >= 2],
        key=lambda x: (-x[1], x[0]),
    )[:340]
    vocab = [f for f, _ in vocab_items]
    vocab_idx = {f: i for i, f in enumerate(vocab)}

    def vectorize(items):
        X = np.zeros((len(items), len(vocab)), dtype=np.float32)
        yi = np.zeros(len(items), dtype=np.int64)
        yr = np.zeros(len(items), dtype=np.int64)
        for row, (text, intent, route) in enumerate(items):
            for f in tokenize_features(text):
                if f in vocab_idx:
                    X[row, vocab_idx[f]] += 1.0
            norm = np.linalg.norm(X[row])
            if norm > 0:
                X[row] /= norm
            yi[row] = INTENTS.index(intent)
            yr[row] = ROUTES.index(route)
        return X, yi, yr

    X_train, yi_train, yr_train = vectorize(train_data)
    X_val, yi_val, yr_val = vectorize(val_data)

    in_dim = len(vocab)
    hidden_dim = 24
    n_intents = len(INTENTS)
    n_routes = len(ROUTES)

    W1 = np.random.randn(in_dim, hidden_dim).astype(np.float32) * math.sqrt(2.0 / in_dim)
    b1 = np.zeros(hidden_dim, dtype=np.float32)
    W_int = np.random.randn(hidden_dim, n_intents).astype(np.float32) * math.sqrt(2.0 / hidden_dim)
    b_int = np.zeros(n_intents, dtype=np.float32)
    W_rte = np.random.randn(hidden_dim, n_routes).astype(np.float32) * math.sqrt(2.0 / hidden_dim)
    b_rte = np.zeros(n_routes, dtype=np.float32)

    params = [W1, b1, W_int, b_int, W_rte, b_rte]
    m_adam = [np.zeros_like(p) for p in params]
    v_adam = [np.zeros_like(p) for p in params]

    lr = 0.015
    reg = 3e-4
    n = len(X_train)

    def softmax(logits):
        m = logits.max(axis=1, keepdims=True)
        e = np.exp(logits - m)
        return e / e.sum(axis=1, keepdims=True)

    for epoch in range(1, 161):
        z1 = X_train @ W1 + b1
        h1 = np.maximum(0.0, z1)

        p_int = softmax(h1 @ W_int + b_int)
        p_rte = softmax(h1 @ W_rte + b_rte)

        loss = (
            -np.log(p_int[np.arange(n), yi_train] + 1e-8).mean()
            - 0.8 * np.log(p_rte[np.arange(n), yr_train] + 1e-8).mean()
            + reg * (np.sum(W1 ** 2) + np.sum(W_int ** 2) + np.sum(W_rte ** 2))
        )

        d_int = p_int.copy()
        d_int[np.arange(n), yi_train] -= 1.0
        d_int /= n

        d_rte = p_rte.copy()
        d_rte[np.arange(n), yr_train] -= 1.0
        d_rte *= (0.8 / n)

        dW_int = h1.T @ d_int + 2 * reg * W_int
        db_int = d_int.sum(axis=0)
        dW_rte = h1.T @ d_rte + 2 * reg * W_rte
        db_rte = d_rte.sum(axis=0)

        dh1 = (d_int @ W_int.T) + (d_rte @ W_rte.T)
        dz1 = dh1 * (z1 > 0)
        dW1 = X_train.T @ dz1 + 2 * reg * W1
        db1 = dz1.sum(axis=0)

        grads = [dW1, db1, dW_int, db_int, dW_rte, db_rte]
        for idx, (p, g) in enumerate(zip(params, grads)):
            m_adam[idx] = 0.9 * m_adam[idx] + 0.1 * g
            v_adam[idx] = 0.999 * v_adam[idx] + 0.001 * (g ** 2)
            m_hat = m_adam[idx] / (1 - 0.9 ** epoch)
            v_hat = v_adam[idx] / (1 - 0.999 ** epoch)
            p -= lr * m_hat / (np.sqrt(v_hat) + 1e-8)

        if epoch in (1, 80, 160):
            vh1 = np.maximum(0.0, X_val @ W1 + b1)
            vi_acc = ((vh1 @ W_int + b_int).argmax(axis=1) == yi_val).mean()
            vr_acc = ((vh1 @ W_rte + b_rte).argmax(axis=1) == yr_val).mean()
            print(f"Epoch {epoch:3d} | loss={loss:.4f} | val_intent={vi_acc:.3f} | val_route={vr_acc:.3f}")

    vh1 = np.maximum(0.0, X_val @ W1 + b1)
    vi_acc = float(((vh1 @ W_int + b_int).argmax(axis=1) == yi_val).mean()) if len(yi_val) else 1.0
    vr_acc = float(((vh1 @ W_rte + b_rte).argmax(axis=1) == yr_val).mean()) if len(yr_val) else 1.0
    param_count = sum(p.size for p in params)

    return {
        "vocab": vocab,
        "intents": INTENTS,
        "routes": ROUTES,
        "inDim": in_dim,
        "hiddenDim": hidden_dim,
        "outDim": n_intents,
        "routeDim": n_routes,
        "paramCount": int(param_count),
        "valAccuracy": round(vi_acc, 4),
        "valRouteAccuracy": round(vr_acc, 4),
        "W1": np.round(W1, 2).tolist(),
        "b1": np.round(b1, 2).tolist(),
        "W2": np.round(W_int, 2).tolist(),
        "b2": np.round(b_int, 2).tolist(),
        "W_route": np.round(W_rte, 2).tolist(),
        "b_route": np.round(b_rte, 2).tolist(),
    }


def train_duration_regressor():
    dur_keywords = [
        "email", "reply", "call", "water", "pay", "clean", "review",
        "read", "outline", "practice", "slides", "deck", "essay",
        "thesis", "architecture", "refactor", "lab", "study", "meeting",
    ]
    samples = [
        ("reply to email", "low", 15),
        ("call dentist", "low", 15),
        ("pay bill", "low", 10),
        ("clean desk", "low", 20),
        ("review pull requests", "medium", 30),
        ("read 20 pages", "medium", 30),
        ("outline introduction", "medium", 40),
        ("practice coding problems", "high", 60),
        ("prepare presentation slides deck", "high", 65),
        ("write ethics essay", "urgent", 90),
        ("finalize architecture spec", "high", 90),
        ("refactor scheduler module", "high", 75),
        ("finish biology lab report", "high", 60),
        ("study calculus chapter", "medium", 45),
        ("team design meeting", "medium", 45),
        ("draft thesis research paper", "urgent", 110),
    ]
    prio_map = {"low": 0.0, "medium": 0.5, "high": 1.0, "urgent": 1.25}
    X, y = [], []
    for title, prio, mins in samples:
        low = title.lower()
        row = [1.0 if kw in low else 0.0 for kw in dur_keywords]
        row.append(prio_map.get(prio, 0.5))
        row.append(1.0)
        X.append(row)
        y.append(float(mins))

    X_np = np.array(X, dtype=np.float32)
    y_np = np.array(y, dtype=np.float32)
    I = np.eye(X_np.shape[1], dtype=np.float32)
    I[-1, -1] = 0.0
    weights = np.linalg.solve(X_np.T @ X_np + 0.5 * I, X_np.T @ y_np)
    mae = float(np.abs(X_np @ weights - y_np).mean())
    print(f"Duration Predictor Ridge MAE: {mae:.2f} mins")
    return {"keywords": dur_keywords, "weights": np.round(weights, 3).tolist(), "maeMins": round(mae, 2)}


def main():
    dataset = build_dataset()
    print(f"Training Multi-Head FlowState Mini-AI on {len(dataset)} samples...")
    intent_model = train_multihead_mlp(dataset)
    dur_model = train_duration_regressor()

    bundle = {
        "modelName": "FlowState-MiniNet-v2",
        "architecture": "Multi-Head ReLU MLP (Intent + Route) + Ridge Duration Predictor",
        "intentModel": intent_model,
        "durationModel": dur_model,
    }
    out_path = os.path.join(os.path.dirname(__file__), "..", "js", "ai-model-weights.js")
    payload = (
        "// Auto-generated by FlowState/ai/train_flow_ai.py\n"
        "(function (global) {\n"
        "  'use strict';\n"
        "  global.FS = global.FS || {};\n"
        "  global.FS.AIWeights = " + json.dumps(bundle, separators=(",", ":")) + ";\n"
        "})(window);\n"
    )
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(payload)

    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported {out_path} ({size_kb:.1f} KB, {intent_model['paramCount']} MLP params)")


if __name__ == "__main__":
    main()
