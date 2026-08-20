const USER_LOCK_THRESHOLD = 5;
const CAPTCHA_THRESHOLD = 3;
const USER_LOCK_DURATION_MS = 3 * 60 * 1000;

function createLoginAttemptService(db) {
  function getUserAttempt(ip, username) {
    return new Promise((resolve, reject) => {
      db.get(
        'SELECT ip, username, attempt_count, locked_until, created_at FROM login_attempts WHERE ip = ? AND username = ?',
        [ip, username],
        (err, row) => {
          if (err) return reject(err);
          resolve(row || { ip, username, attempt_count: 0, locked_until: 0, created_at: 0 });
        }
      );
    });
  }

  function getIpAttempt(ip) {
    return new Promise((resolve, reject) => {
      db.get(
        'SELECT ip, username, attempt_count, locked_until, created_at FROM login_attempts WHERE ip = ? AND username IS NULL',
        [ip],
        (err, row) => {
          if (err) return reject(err);
          resolve(row || { ip, username: null, attempt_count: 0, locked_until: 0, created_at: 0 });
        }
      );
    });
  }

  function incrementUserAttempt(ip, username) {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.get(
          'SELECT id, attempt_count FROM login_attempts WHERE ip = ? AND username = ?',
          [ip, username],
          (err, row) => {
            if (err) return reject(err);
            const newCount = (row ? row.attempt_count : 0) + 1;
            if (row) {
              db.run(
                'UPDATE login_attempts SET attempt_count = ?, created_at = ? WHERE id = ?',
                [newCount, Date.now(), row.id],
                (err) => (err ? reject(err) : resolve(newCount))
              );
            } else {
              db.run(
                'INSERT INTO login_attempts (ip, username, attempt_count, locked_until, created_at) VALUES (?, ?, ?, 0, ?)',
                [ip, username, newCount, Date.now()],
                (err) => (err ? reject(err) : resolve(newCount))
              );
            }
          }
        );
      });
    });
  }

  function incrementIpAttempt(ip) {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.get(
          'SELECT id, attempt_count FROM login_attempts WHERE ip = ? AND username IS NULL',
          [ip],
          (err, row) => {
            if (err) return reject(err);
            const newCount = (row ? row.attempt_count : 0) + 1;
            if (row) {
              db.run(
                'UPDATE login_attempts SET attempt_count = ?, created_at = ? WHERE id = ?',
                [newCount, Date.now(), row.id],
                (err) => (err ? reject(err) : resolve(newCount))
              );
            } else {
              db.run(
                'INSERT INTO login_attempts (ip, username, attempt_count, locked_until, created_at) VALUES (?, NULL, ?, 0, ?)',
                [ip, newCount, Date.now()],
                (err) => (err ? reject(err) : resolve(newCount))
              );
            }
          }
        );
      });
    });
  }

  function lockUser(ip, username, durationMs) {
    return new Promise((resolve, reject) => {
      db.run(
        'UPDATE login_attempts SET locked_until = ? WHERE ip = ? AND username = ?',
        [Date.now() + durationMs, ip, username],
        function (err) {
          if (err) return reject(err);
          if (this.changes === 0) {
            db.run(
              'INSERT INTO login_attempts (ip, username, attempt_count, locked_until, created_at) VALUES (?, ?, 0, ?, ?)',
              [ip, username, Date.now() + durationMs, Date.now()],
              (err) => (err ? reject(err) : resolve())
            );
          } else {
            resolve();
          }
        }
      );
    });
  }

  function unlockIp(ip) {
    return new Promise((resolve, reject) => {
      db.run(
        'DELETE FROM login_attempts WHERE ip = ? AND username IS NULL',
        [ip],
        (err) => (err ? reject(err) : resolve())
      );
    });
  }

  function resetUserAttempts(username) {
    return new Promise((resolve, reject) => {
      db.run(
        'DELETE FROM login_attempts WHERE username = ?',
        [username],
        (err) => (err ? reject(err) : resolve())
      );
    });
  }

  function resetIpUserAttempt(ip, username) {
    return new Promise((resolve, reject) => {
      db.run(
        'DELETE FROM login_attempts WHERE ip = ? AND username = ?',
        [ip, username],
        (err) => (err ? reject(err) : resolve())
      );
    });
  }

  function checkLock(record) {
    if (!record || !record.locked_until) return null;
    const now = Date.now();
    if (record.locked_until > now) {
      return { locked: true, remainingSeconds: Math.ceil((record.locked_until - now) / 1000) };
    }
    return null;
  }

  async function recordFailure(ip, username) {
    const userCount = await incrementUserAttempt(ip, username);
    const ipCount = await incrementIpAttempt(ip);

    if (userCount >= USER_LOCK_THRESHOLD) {
      await lockUser(ip, username, USER_LOCK_DURATION_MS);
    }

    return { userCount, ipCount };
  }

  return {
    USER_LOCK_THRESHOLD,
    CAPTCHA_THRESHOLD,
    USER_LOCK_DURATION_MS,
    getUserAttempt,
    getIpAttempt,
    incrementUserAttempt,
    incrementIpAttempt,
    lockUser,
    unlockIp,
    resetUserAttempts,
    resetIpUserAttempt,
    checkLock,
    recordFailure
  };
}

module.exports = { createLoginAttemptService };
