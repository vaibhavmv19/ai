import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import VideoFeed from "../components/VideoFeed";
import { PageLoader, ErrorPanel } from "../components/UIStates";
import { api, rememberSession, forgetSession } from "../services/api";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function Feed() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [finishing, setFinishing] = useState(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await api.getSession(sessionId);
      rememberSession(data.id);
      if (data.state === "VERIFIED") {
        navigate(`/verify/${data.id}`, { replace: true });
        return;
      }
      if (data.state === "COMPLETED") {
        navigate(`/results/${data.id}`, { replace: true });
        return;
      }
      if (data.state === "FINALIZING") {
        navigate(`/learning/${data.id}`, { replace: true });
        return;
      }
      if (data.state === "NOT_STARTED") {
        setLoadError("This experiment has not started yet.");
        return;
      }
      if (data.state === "IN_PROGRESS" && data.final_video_ended) {
        navigate(`/learning/${data.id}`, {
          replace: true,
          state: { reason: "final_video_ended" },
        });
        return;
      }
      setSession(data);
    } catch (err) {
      if (err?.status === 404) forgetSession();
      setLoadError(err?.message || "Could not load this session.");
    } finally {
      setLoading(false);
    }
  }, [navigate, sessionId]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!error) return undefined;
    const timer = window.setTimeout(() => setError(""), 5000);
    return () => window.clearTimeout(timer);
  }, [error]);

  const handleError = useCallback((err) => {
    setError(
      err?.message ||
        "An interaction could not be recorded. The experiment is still running."
    );
  }, []);

  const handleFinalize = useCallback(
    async (reason = "user_finished") => {
      if (finishing || !session) return;
      setFinishing(true);
      setError("");
      window.dispatchEvent(new Event("behavioral-ai:flush"));
      await wait(700);
      navigate(`/learning/${session.id}`, { state: { reason } });
    },
    [finishing, navigate, session]
  );

  const handleFinish = useCallback(() => {
    handleFinalize("user_finished");
  }, [handleFinalize]);

  const handleFinalEnded = useCallback(() => {
    handleFinalize("final_video_ended");
  }, [handleFinalize]);

  if (loading) return <PageLoader label="Preparing the reel" />;
  if (loadError) {
    return (
      <ErrorPanel
        title="This session could not be opened."
        message={loadError}
        onRetry={loadSession}
      />
    );
  }
  if (!session) return null;

  return (
    <VideoFeed
      session={session}
      initialIndex={session.progress?.current_index || 0}
      onFinish={handleFinish}
      onFinalEnded={handleFinalEnded}
      finishing={finishing}
      error={error}
      onError={handleError}
    />
  );
}
