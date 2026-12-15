using System.Net;
using System.Net.Sockets;

namespace Sinf.Desktop.Core;

/// <summary>
/// Runs on the teacher's computer: hears "where is the lesson?" on the network and answers with the
/// lesson address (ADR-014 §3), signed with this computer's key together with the asker's nonce (H9).
/// It answers only the asker, never broadcasts on its own.
/// </summary>
public sealed class TeacherBeacon : IDisposable
{
    private readonly UdpClient socket;
    private readonly CancellationTokenSource stop = new();
    private readonly Func<string?> lessonUrl;
    private readonly string? name;
    private readonly Func<string?> exitHash;
    private readonly Func<string?, bool> isLocked;
    private readonly TeacherIdentity identity;
    private readonly SeenComputers? seen;
    private readonly Func<RoomKey?> room;

    /// <param name="lessonUrl">Read on every question: the address may appear after the network does.</param>
    /// <param name="exitHash">Read on every question too: a new password reaches students at their next search.</param>
    /// <param name="identity">This computer's key; the beacon signs with it and does not own it.</param>
    /// <param name="bind">Where to listen; the whole network by default, loopback in tests.</param>
    /// <param name="isLocked">Whether the asking computer (by its name) stays locked; asked of this
    /// computer's lesson server on every question and signed into the answer (review 2026-11-25).</param>
    /// <param name="seen">Where the names of the asking computers go, for "ПК на связи" (K2).</param>
    /// <param name="room">This room's key (ADR-028), read on every question: a question marked with
    /// another room is not answered, and answers prove the code.</param>
    public TeacherBeacon(
        Func<string?> lessonUrl,
        string? name,
        TeacherIdentity identity,
        Func<string?>? exitHash = null,
        IPEndPoint? bind = null,
        Func<string?, bool>? isLocked = null,
        SeenComputers? seen = null,
        Func<RoomKey?>? room = null)
    {
        this.seen = seen;
        this.room = room ?? (() => null);
        this.lessonUrl = lessonUrl;
        this.identity = identity;
        this.name = name;
        this.exitHash = exitHash ?? (() => null);
        this.isLocked = isLocked ?? (_ => false);
        socket = new UdpClient(bind ?? new IPEndPoint(IPAddress.Any, Discovery.Port));
        _ = Task.Run(() => ListenAsync(stop.Token));
    }

    /// <summary>The port actually listened on (tests ask for any free one).</summary>
    public int Port => ((IPEndPoint)socket.Client.LocalEndPoint!).Port;

    /// <summary>How many questions were answered — for the window and for tests.</summary>
    public int Answered { get; private set; }

    /// <summary>How many questions came from computers of another room and were left to their teacher.</summary>
    public int Strangers { get; private set; }

    private async Task ListenAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            UdpReceiveResult received;
            try
            {
                received = await socket.ReceiveAsync(token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                return;
            }
            catch (ObjectDisposedException)
            {
                return;
            }
            catch (SocketException)
            {
                // A reset from an asker that went away; keep listening.
                continue;
            }

            var url = lessonUrl();
            var question = Discovery.ReadRequest(received.Buffer);
            if (question is null)
            {
                continue;
            }

            // A computer of another room in the same network: its own teacher answers it (ADR-028).
            var key = room();
            if (key is not null && question.RoomTag is not null && question.RoomTag != key.Tag)
            {
                Strangers++;
                seen?.SawStranger(question.Pc, DateTimeOffset.UtcNow);
                continue;
            }

            seen?.Saw(question.Pc, DateTimeOffset.UtcNow, question.Version);
            if (url is null)
            {
                continue;
            }

            try
            {
                var answer = Discovery.Answer(
                    question.Nonce,
                    url,
                    name,
                    exitHash(),
                    identity,
                    question.Pc,
                    isLocked(question.Pc),
                    key,
                    question.Version);
                await socket.SendAsync(answer, received.RemoteEndPoint, token).ConfigureAwait(false);
                Answered++;
            }
            catch (Exception error) when (error is SocketException or OperationCanceledException or ObjectDisposedException)
            {
                // The asker will ask again in three seconds.
            }
        }
    }

    public void Dispose()
    {
        stop.Cancel();
        socket.Dispose();
        stop.Dispose();
    }
}
