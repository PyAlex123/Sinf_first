using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Sinf.Desktop.Core;

/// <summary>
/// The room code (ADR-028, K3): six digits the teacher's computer makes once and the installer of
/// every student computer in that room is given. With it a new student computer finds the teacher of
/// its own room, not the first one that answers, and needs no administrator's password to trust it.
/// </summary>
public static class RoomCode
{
    public const int Length = 6;

    /// <summary>A fresh code: six random digits.</summary>
    public static string New() =>
        RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6", CultureInfo.InvariantCulture);

    /// <summary>Six digits as typed: spaces and dashes are allowed between them ("482 193", "482-193").</summary>
    public static bool TryNormalize(string? input, out string code)
    {
        code = new string((input ?? string.Empty).Where(c => c is not (' ' or '-' or ' ')).ToArray());
        if (code.Length == Length && code.All(char.IsAsciiDigit))
        {
            return true;
        }

        code = string.Empty;
        return false;
    }

    /// <summary>As the teacher reads it out: "482 193".</summary>
    public static string Format(string code) =>
        code.Length == Length ? $"{code[..3]} {code[3..]}" : code;
}

/// <summary>
/// The secret both sides draw from the room code (ADR-028). The teacher's answer carries a proof made
/// with it, bound to the asker's nonce, the address and the teacher's key; a student computer with the
/// code checks it. The key is stretched (PBKDF2), so guessing the six digits from a captured answer
/// costs hours of a computer's time, not milliseconds; guessing them against a student computer is
/// slowed by <see cref="RoomGate"/>.
/// </summary>
public sealed class RoomKey
{
    public const int Iterations = 100_000;
    private static readonly byte[] Salt = Encoding.UTF8.GetBytes("sinf-room-v1");
    private readonly byte[] key;

    private RoomKey(byte[] key)
    {
        this.key = key;
        Tag = Convert.ToBase64String(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes("sinf-room-tag"))[..6]);
    }

    /// <summary>Null when the code is not six digits.</summary>
    public static RoomKey? From(string? code) =>
        RoomCode.TryNormalize(code, out var normal)
            ? new RoomKey(Rfc2898DeriveBytes.Pbkdf2(normal, Salt, Iterations, HashAlgorithmName.SHA256, 32))
            : null;

    /// <summary>
    /// A short mark of the room in a student's question: the teacher of another room keeps silent, and
    /// "ПК-07 asks another room" can be told (K4). It says no more about the code than an answer does.
    /// </summary>
    public string Tag { get; }

    /// <summary>The proof in an answer: this room's teacher, for this key and exactly this answer.</summary>
    public string Prove(string teacherKey, string signed) =>
        Convert.ToBase64String(Mac(teacherKey, signed));

    public bool Verify(string teacherKey, string signed, string? proof)
    {
        if (proof is null || proof.Length > 64)
        {
            return false;
        }

        try
        {
            return CryptographicOperations.FixedTimeEquals(Convert.FromBase64String(proof), Mac(teacherKey, signed));
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private byte[] Mac(string teacherKey, string signed) =>
        HMACSHA256.HashData(key, Encoding.UTF8.GetBytes($"sinf-room\n{teacherKey}\n{signed}"));
}

/// <summary>
/// Answers without this room's proof, counted on a student computer that has not met its teacher yet
/// (ADR-028). Each one may be somebody guessing the code; after <see cref="Limit"/> of them within
/// <see cref="Window"/> the computer listens to no new teacher for <see cref="Pause"/>, so the six
/// digits cannot be found by asking. The teacher it already knows is not affected.
/// </summary>
public sealed class RoomGate
{
    public const int Limit = 10;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan Pause = TimeSpan.FromMinutes(5);

    private readonly object gate = new();
    private DateTimeOffset windowStart = DateTimeOffset.MinValue;
    private int bad;
    private DateTimeOffset pausedUntil = DateTimeOffset.MinValue;

    public bool IsPaused(DateTimeOffset now)
    {
        lock (gate)
        {
            return now < pausedUntil;
        }
    }

    /// <summary>An answer without the proof (or with a wrong one) arrived.</summary>
    public void Bad(DateTimeOffset now)
    {
        lock (gate)
        {
            if (now - windowStart > Window)
            {
                windowStart = now;
                bad = 0;
            }

            bad++;
            if (bad >= Limit)
            {
                pausedUntil = now + Pause;
                bad = 0;
                windowStart = DateTimeOffset.MinValue;
            }
        }
    }
}
