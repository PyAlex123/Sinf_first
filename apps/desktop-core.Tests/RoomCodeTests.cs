using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Sinf.Desktop.Core;
using Xunit;

namespace Sinf.Desktop.Core.Tests;

public class RoomCodeTests
{
    private static readonly TeacherIdentity Teacher = TeacherIdentity.Create();
    private static readonly RoomKey Room = RoomKey.From("482193")!;
    private static readonly RoomKey OtherRoom = RoomKey.From("482194")!;
    private const string Url = "http://192.168.1.15:3000";

    [Theory]
    [InlineData("482193", "482193")]
    [InlineData("482 193", "482193")]
    [InlineData(" 482-193 ", "482193")]
    [InlineData("000000", "000000")]
    public void A_code_is_six_digits_as_typed(string input, string expected)
    {
        Assert.True(RoomCode.TryNormalize(input, out var code));
        Assert.Equal(expected, code);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("48219")]
    [InlineData("4821930")]
    [InlineData("48219a")]
    [InlineData("４８２１９３")]
    [InlineData("482.193")]
    public void Anything_else_is_not_a_code(string? input)
    {
        Assert.False(RoomCode.TryNormalize(input, out var code));
        Assert.Equal(string.Empty, code);
        Assert.Null(RoomKey.From(input));
    }

    [Fact]
    public void New_codes_are_six_digits_and_differ()
    {
        var codes = Enumerable.Range(0, 20).Select(_ => RoomCode.New()).ToList();
        Assert.All(codes, c => Assert.True(RoomCode.TryNormalize(c, out var n) && n == c));
        Assert.True(codes.Distinct().Count() > 15);
        Assert.Equal("482 193", RoomCode.Format("482193"));
    }

    [Fact]
    public void The_same_code_gives_the_same_key_and_tag()
    {
        Assert.Equal(Room.Tag, RoomKey.From("482 193")!.Tag);
        Assert.NotEqual(Room.Tag, OtherRoom.Tag);
        Assert.DoesNotContain("482193", Room.Tag, StringComparison.Ordinal);
    }

    private static TeacherFound? Ask(RoomKey? teacherRoom, RoomKey? studentRoom, string? pinned = null, string pc = "ПК-05")
    {
        var nonce = Discovery.NewNonce();
        var answer = Discovery.Answer(nonce, Url, "ПК учителя", null, Teacher, pc, room: teacherRoom);
        return Discovery.ReadAnswer(answer, nonce, pinned, pc, studentRoom);
    }

    [Fact]
    public void An_answer_of_the_same_room_proves_the_code()
    {
        Assert.True(Ask(Room, Room)?.RoomProven);
    }

    [Fact]
    public void An_answer_of_another_room_or_without_a_code_does_not()
    {
        Assert.False(Ask(OtherRoom, Room)?.RoomProven);
        Assert.False(Ask(null, Room)?.RoomProven);
        // A computer without a code reads every signed answer as before.
        Assert.False(Ask(Room, null)?.RoomProven);
        Assert.Equal(Url, Ask(Room, null)?.Url);
    }

    [Fact]
    public void A_proof_does_not_carry_over_to_another_address_key_or_computer()
    {
        var nonce = Discovery.NewNonce();
        var answer = JsonNode.Parse(Discovery.Answer(nonce, Url, "ПК учителя", null, Teacher, "ПК-05", room: Room))!;

        // Another computer's answer: the signature and the proof are for ПК-05.
        Assert.Null(Discovery.ReadAnswer(Encoding.UTF8.GetBytes(answer.ToJsonString()), nonce, null, "ПК-06", Room));

        // A stranger re-signs the answer with its own key and keeps the proof.
        using var stranger = TeacherIdentity.Create();
        var forged = JsonNode.Parse(Discovery.Answer(nonce, Url, "ПК учителя", null, stranger, "ПК-05"))!;
        forged["rp"] = answer["rp"]!.GetValue<string>();
        var read = Discovery.ReadAnswer(Encoding.UTF8.GetBytes(forged.ToJsonString()), nonce, null, "ПК-05", Room);
        Assert.False(read?.RoomProven);

        // Another address under the real teacher's proof is not signed at all.
        answer["url"] = "http://192.168.1.66:3000";
        Assert.Null(Discovery.ReadAnswer(Encoding.UTF8.GetBytes(answer.ToJsonString()), nonce, null, "ПК-05", Room));
    }

    [Fact]
    public void An_old_answer_does_not_fit_a_new_question()
    {
        var old = Discovery.NewNonce();
        var answer = Discovery.Answer(old, Url, "ПК учителя", null, Teacher, "ПК-05", room: Room);
        Assert.Null(Discovery.ReadAnswer(answer, Discovery.NewNonce(), null, "ПК-05", Room));
    }

    [Fact]
    public void A_mangled_proof_is_no_proof()
    {
        var nonce = Discovery.NewNonce();
        var answer = JsonNode.Parse(Discovery.Answer(nonce, Url, null, null, Teacher, "ПК-05", room: Room))!;
        foreach (var proof in new[] { "not base64!", new string('A', 200), "", "AAAA" })
        {
            answer["rp"] = proof;
            var read = Discovery.ReadAnswer(Encoding.UTF8.GetBytes(answer.ToJsonString()), nonce, null, "ПК-05", Room);
            Assert.False(read?.RoomProven);
        }
    }

    [Fact]
    public void A_question_carries_the_room_tag_and_an_old_question_is_still_answered()
    {
        var question = Discovery.ReadRequest(Discovery.Request(Discovery.NewNonce(), "ПК-05", Room.Tag));
        Assert.Equal(Room.Tag, question?.RoomTag);
        Assert.Equal(Discovery.Version, question?.Version);

        // A student computer not updated yet asks in version 3 and gets a version 3 answer.
        var nonce = Discovery.NewNonce();
        var v3 = Encoding.UTF8.GetBytes($"{{\"app\":\"sinf\",\"v\":3,\"type\":\"find\",\"n\":\"{nonce}\",\"pc\":\"ПК-05\"}}");
        var old = Discovery.ReadRequest(v3);
        Assert.Equal(3, old?.Version);
        Assert.Null(old?.RoomTag);
        var answer = JsonNode.Parse(Discovery.Answer(nonce, Url, null, null, Teacher, "ПК-05", room: Room, version: 3))!;
        Assert.Equal(3, answer["v"]!.GetValue<int>());
        Assert.Null(answer["rp"]);

        // A version 4 computer does not take a version 3 answer.
        Assert.Null(Discovery.ReadAnswer(Encoding.UTF8.GetBytes(answer.ToJsonString()), nonce, null, "ПК-05"));
    }

    [Fact]
    public void The_gate_pauses_after_too_many_wrong_answers()
    {
        var gate = new RoomGate();
        var now = new DateTimeOffset(2026, 12, 15, 9, 0, 0, TimeSpan.Zero);
        for (var i = 0; i < RoomGate.Limit - 1; i++)
        {
            gate.Bad(now);
        }

        Assert.False(gate.IsPaused(now));
        gate.Bad(now);
        Assert.True(gate.IsPaused(now));
        Assert.True(gate.IsPaused(now + RoomGate.Pause - TimeSpan.FromSeconds(1)));
        Assert.False(gate.IsPaused(now + RoomGate.Pause));
    }

    [Fact]
    public void Slow_wrong_answers_do_not_pause()
    {
        var gate = new RoomGate();
        var now = new DateTimeOffset(2026, 12, 15, 9, 0, 0, TimeSpan.Zero);
        for (var i = 0; i < 50; i++)
        {
            gate.Bad(now + TimeSpan.FromSeconds(10 * i));
        }

        Assert.False(gate.IsPaused(now + TimeSpan.FromSeconds(500)));
    }

    [Fact]
    public async Task A_new_computer_finds_the_teacher_of_its_room_and_not_the_one_next_door()
    {
        using var nextDoor = TeacherIdentity.Create();
        using var other = new TeacherBeacon(
            () => "http://192.168.1.66:3000",
            "Кабинет 205",
            nextDoor,
            bind: new IPEndPoint(IPAddress.Loopback, 0),
            room: () => OtherRoom);
        using var own = new TeacherBeacon(
            () => Url,
            "Кабинет 204",
            Teacher,
            bind: new IPEndPoint(IPAddress.Loopback, 0),
            room: () => Room);
        var found = await TeacherFinder.FindAsync(
            [new IPEndPoint(IPAddress.Loopback, other.Port), new IPEndPoint(IPAddress.Loopback, own.Port)],
            TimeSpan.FromSeconds(3),
            pc: "ПК-05",
            room: Room,
            gate: new RoomGate());
        Assert.Equal(Url, found?.Url);
        Assert.True(found?.RoomProven);
        // The teacher next door kept silent: the question was marked with another room. Its beacon
        // reads the question on its own thread, and the search ends the moment the right teacher
        // answers — so the count is waited for, not read at once.
        for (var i = 0; i < 100 && other.Strangers == 0; i++)
        {
            await Task.Delay(20);
        }

        Assert.Equal(0, other.Answered);
        Assert.Equal(1, other.Strangers);
    }

    [Fact]
    public async Task A_new_computer_with_a_code_ignores_a_teacher_without_one()
    {
        using var stranger = TeacherIdentity.Create();
        using var beacon = new TeacherBeacon(
            () => "http://192.168.1.66:3000",
            "Ноутбук",
            stranger,
            bind: new IPEndPoint(IPAddress.Loopback, 0));
        var gate = new RoomGate();
        var found = await TeacherFinder.FindAsync(
            [new IPEndPoint(IPAddress.Loopback, beacon.Port)],
            TimeSpan.FromMilliseconds(600),
            pc: "ПК-05",
            room: Room,
            gate: gate);
        Assert.Null(found);
        Assert.Equal(1, beacon.Answered);
    }

    [Fact]
    public async Task A_computer_that_knows_its_teacher_needs_no_proof()
    {
        using var beacon = new TeacherBeacon(
            () => Url,
            "Кабинет 204",
            Teacher,
            bind: new IPEndPoint(IPAddress.Loopback, 0));
        var found = await TeacherFinder.FindAsync(
            [new IPEndPoint(IPAddress.Loopback, beacon.Port)],
            TimeSpan.FromSeconds(3),
            Teacher.PublicKey,
            pc: "ПК-05",
            room: Room,
            gate: new RoomGate());
        Assert.Equal(Url, found?.Url);
    }

    [Fact]
    public async Task While_the_gate_pauses_no_new_teacher_is_heard()
    {
        using var beacon = new TeacherBeacon(
            () => Url,
            "Кабинет 204",
            Teacher,
            bind: new IPEndPoint(IPAddress.Loopback, 0),
            room: () => Room);
        var gate = new RoomGate();
        for (var i = 0; i < RoomGate.Limit; i++)
        {
            gate.Bad(DateTimeOffset.UtcNow);
        }

        var found = await TeacherFinder.FindAsync(
            [new IPEndPoint(IPAddress.Loopback, beacon.Port)],
            TimeSpan.FromMilliseconds(600),
            pc: "ПК-05",
            room: Room,
            gate: gate);
        Assert.Null(found);
    }
}
