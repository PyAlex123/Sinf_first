using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Sinf.Desktop.Core;

/// <summary>What a student computer learns from the teacher's answer.</summary>
/// <param name="Url">Where the lesson is.</param>
/// <param name="ExitHash">Hash of the administrator's exit password (H3), when the teacher has set one.</param>
/// <param name="TeacherKey">The teacher computer's public key that signed the answer (H9).</param>
/// <param name="Name">The teacher computer's name, shown when a new computer meets it.</param>
/// <param name="Locked">Whether the asking computer is to stay locked (review 2026-11-25), signed.</param>
/// <param name="RoomProven">The answer carries the proof of this computer's room code (ADR-028).</param>
public sealed record TeacherFound(
    string Url,
    string? ExitHash,
    string TeacherKey,
    string? Name = null,
    bool Locked = false,
    bool RoomProven = false);

/// <summary>A student computer's question: its fresh nonce and, when it has one, its name in the room.</summary>
/// <param name="Version">The asker's protocol version: an older computer gets an answer it can read.</param>
/// <param name="RoomTag">The mark of the asker's room (ADR-028); null on a computer without a room code.</param>
public sealed record DiscoveryQuestion(string Nonce, string? Pc, int Version = Discovery.Version, string? RoomTag = null);

/// <summary>
/// How a student computer finds the teacher's (ADR-014 §3). The student broadcasts a short question on
/// UDP with a fresh random nonce; the teacher's app answers with the address of its lesson, signed
/// together with that nonce by its own key (H9). Both messages are tiny JSON with a protocol version,
/// like the lesson protocol (CLAUDE.md §5.6).
/// </summary>
public static class Discovery
{
    public const int Port = 41234;

    /// <summary>
    /// 4: the question carries the room's mark and the answer the room code's proof (ADR-028, K3).
    /// 3: the question names the computer and the signed answer says whether it stays locked (review
    /// 2026-11-25). 2: answers are signed (H9). A teacher's computer still answers a version 3
    /// question, so student computers not yet updated keep their lesson; a student computer takes
    /// only version 4 answers.
    /// </summary>
    public const int Version = 4;

    /// <summary>The oldest question a teacher's computer answers.</summary>
    public const int OldestVersion = 3;
    private const string App = "sinf";

    /// <summary>Anything longer is not ours; reading it would only cost time.</summary>
    public const int MaxMessageBytes = 1024;

    private sealed record Message(
        [property: JsonPropertyName("app")] string? App,
        [property: JsonPropertyName("v")] int V,
        [property: JsonPropertyName("type")] string? Type,
        [property: JsonPropertyName("n")] string? Nonce = null,
        [property: JsonPropertyName("url")] string? Url = null,
        [property: JsonPropertyName("name")] string? Name = null,
        [property: JsonPropertyName("exit")] string? Exit = null,
        [property: JsonPropertyName("key")] string? Key = null,
        [property: JsonPropertyName("sig")] string? Sig = null,
        [property: JsonPropertyName("pc")] string? Pc = null,
        [property: JsonPropertyName("locked")] bool? Locked = null,
        [property: JsonPropertyName("rt")] string? RoomTag = null,
        [property: JsonPropertyName("rp")] string? RoomProof = null);

    /// <summary>A new question's nonce: an old answer replayed later does not fit it.</summary>
    public static string NewNonce() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));

    /// <param name="pc">This computer's name in the room, so the teacher can say whether it stays locked.</param>
    /// <param name="roomTag">The mark of this computer's room (<see cref="RoomKey.Tag"/>), when it has a code.</param>
    public static byte[] Request(string nonce, string? pc = null, string? roomTag = null) =>
        Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Message(App, Version, "find", nonce, Pc: pc, RoomTag: roomTag)));

    /// <summary>A question, or null when the bytes are not one. A name that is not a computer name is dropped.</summary>
    public static DiscoveryQuestion? ReadRequest(ReadOnlySpan<byte> data)
    {
        if (Read(data, OldestVersion) is not { Type: "find", Nonce: { } nonce } message || !IsNonce(nonce))
        {
            return null;
        }

        var tag = message.V >= 4 && message.RoomTag is { Length: > 0 and <= 16 } t ? t : null;
        return new DiscoveryQuestion(nonce, PcName.TryNormalize(message.Pc, out var pc) ? pc : null, message.V, tag);
    }

    private static bool IsNonce(string nonce) =>
        nonce.Length is >= 16 and <= 64 && nonce.All(c => char.IsAsciiLetterOrDigit(c) || c is '+' or '/' or '=');

    /// <summary>
    /// What the teacher's key signs: the asker's nonce and name, and everything the student will act
    /// on — the address, the teacher computer's name, the exit hash and the lock. One line each, so no
    /// field can borrow another's; the nonce makes a lock answer fresh without any clock.
    /// </summary>
    private static string Signed(int version, string nonce, string url, string? name, string? exit, string? pc, bool locked) =>
        $"sinf-here\n{version}\n{nonce}\n{url}\n{name}\n{exit}\n{pc}\n{(locked ? 1 : 0)}";

    /// <summary>
    /// The teacher's answer: where its lesson is, which computer it is, and the hash of the exit
    /// password for the kiosks (H3) — the hash only, never the password — signed by its key (H9).
    /// </summary>
    /// <param name="pc">The asker's name, as it asked; part of the signature, not repeated in the answer.</param>
    /// <param name="locked">Whether that computer stays locked now.</param>
    /// <param name="room">This room's key (ADR-028): the answer proves the code; null without a code.</param>
    /// <param name="version">The asker's version: a version 3 computer gets a version 3 answer, without a proof.</param>
    public static byte[] Answer(
        string nonce,
        string lessonUrl,
        string? name,
        string? exitHash,
        TeacherIdentity identity,
        string? pc = null,
        bool locked = false,
        RoomKey? room = null,
        int version = Version)
    {
        var signed = Signed(version, nonce, lessonUrl, name, exitHash, pc, locked);
        return Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Message(
            App,
            version,
            "here",
            nonce,
            lessonUrl,
            name,
            exitHash,
            identity.PublicKey,
            identity.Sign(signed),
            Locked: locked,
            RoomProof: version >= 4 ? room?.Prove(identity.PublicKey, signed) : null)));
    }

    /// <summary>
    /// What a teacher's answer says, or null when it is not one we trust: not an answer to our nonce,
    /// not signed by the key it shows, signed by another key than the one this computer remembers, or
    /// pointing outside the school network.
    /// </summary>
    /// <param name="nonce">The nonce of our own question.</param>
    /// <param name="pinnedKey">The teacher this computer met first (H9, author's choice); null before that.</param>
    /// <param name="pc">The name this computer asked with: an answer signed for another computer does not fit.</param>
    /// <param name="room">This computer's room key: <see cref="TeacherFound.RoomProven"/> says whether the answer proves it.</param>
    public static TeacherFound? ReadAnswer(
        ReadOnlySpan<byte> data,
        string nonce,
        string? pinnedKey,
        string? pc = null,
        RoomKey? room = null)
    {
        var message = Read(data, Version);
        var locked = message?.Locked == true;
        if (message is not { Type: "here", Url: { } rawUrl, Key: { } key }
            || message.Nonce != nonce
            || (pinnedKey is not null && key != pinnedKey))
        {
            return null;
        }

        var signed = Signed(Version, nonce, rawUrl, message.Name, message.Exit, pc, locked);
        if (!TeacherIdentity.Verify(key, signed, message.Sig) || !TeacherAddress.TryNormalize(rawUrl, out var url))
        {
            return null;
        }

        // A hash we cannot read is dropped, not passed on: the kiosk would never open with it.
        var exit = ExitPassword.IsWellFormed(message.Exit) ? message.Exit : null;
        var proven = room?.Verify(key, signed, message.RoomProof) == true;
        return new TeacherFound(url, exit, key, message.Name, locked, proven);
    }

    /// <summary>One of our messages of a version from <paramref name="oldest"/> to the current one, or null.</summary>
    private static Message? Read(ReadOnlySpan<byte> data, int oldest)
    {
        if (data.Length == 0 || data.Length > MaxMessageBytes)
        {
            return null;
        }

        try
        {
            var message = JsonSerializer.Deserialize<Message>(data);
            return message is { App: App } && message.V >= oldest && message.V <= Version ? message : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// The directed broadcast address of a network: 192.168.1.15 with mask 255.255.255.0 gives
    /// 192.168.1.255. Windows sends 255.255.255.255 out of one adapter only, so each one gets its own.
    /// </summary>
    public static IPAddress DirectedBroadcast(IPAddress address, IPAddress mask)
    {
        var a = address.GetAddressBytes();
        var m = mask.GetAddressBytes();
        if (a.Length != 4 || m.Length != 4)
        {
            throw new ArgumentException("IPv4 only");
        }

        var result = new byte[4];
        for (var i = 0; i < 4; i++)
        {
            result[i] = (byte)(a[i] | ~m[i]);
        }

        return new IPAddress(result);
    }
}
