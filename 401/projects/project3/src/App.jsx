import { useMemo, useState } from "react";
import {
  mockNotifications,
  mockPosts,
  mockThreads,
  mockUsers
} from "./data/mockData";
import AppHeader from "./components/AppHeader";
import AuthPanel from "./components/AuthPanel";
import FeedPanel from "./components/FeedPanel";
import MessagesPanel from "./components/MessagesPanel";
import NotificationsPanel from "./components/NotificationsPanel";
import ProfilePanel from "./components/ProfilePanel";
import TabNav from "./components/TabNav";

const nextId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

const fmt = (iso) => new Date(iso).toLocaleString();

export default function App() {
  const [users, setUsers] = useState(mockUsers);
  const [posts, setPosts] = useState(mockPosts);
  const [threads, setThreads] = useState(mockThreads);
  const [notifications, setNotifications] = useState(mockNotifications);

  const [sessionUserId, setSessionUserId] = useState("");
  const [newUsername, setNewUsername] = useState("");

  const [activeTab, setActiveTab] = useState("Feed");
  const [draftPost, setDraftPost] = useState("");
  const [commentDrafts, setCommentDrafts] = useState({});

  const [selectedThreadId, setSelectedThreadId] = useState("t1");
  const [draftMessage, setDraftMessage] = useState("");

  const [bioDraft, setBioDraft] = useState("");

  const me = users.find((u) => u.id === sessionUserId) || null;

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  const contacts = useMemo(() => {
    if (!me) return [];
    return users.filter((u) => u.id !== me.id);
  }, [users, me]);

  const addNotification = (message, type, actorId) => {
    if (!me) return;
    setNotifications((prev) => [
      {
        id: nextId("n"),
        userId: me.id,
        type,
        actorId,
        message,
        createdAt: new Date().toISOString(),
        read: false
      },
      ...prev
    ]);
  };

  const login = (userId) => {
    setSessionUserId(userId);
    setBioDraft(users.find((u) => u.id === userId)?.bio || "");
  };

  const register = () => {
    const trimmed = newUsername.trim().toLowerCase();
    if (!trimmed) return;
    if (users.some((u) => u.username.toLowerCase() === trimmed)) return;

    const created = {
      id: nextId("u"),
      username: trimmed,
      fullName: trimmed,
      bio: "New here. Building in public.",
      avatar: trimmed.slice(0, 2).toUpperCase()
    };

    setUsers((prev) => [created, ...prev]);
    setNewUsername("");
    setSessionUserId(created.id);
    setBioDraft(created.bio);
  };

  const createPost = () => {
    if (!me || !draftPost.trim()) return;
    const post = {
      id: nextId("p"),
      authorId: me.id,
      content: draftPost.trim(),
      createdAt: new Date().toISOString(),
      likes: [],
      comments: []
    };
    setPosts((prev) => [post, ...prev]);
    setDraftPost("");
  };

  const toggleLike = (postId) => {
    if (!me) return;

    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        const hasLiked = post.likes.includes(me.id);
        const likes = hasLiked
          ? post.likes.filter((id) => id !== me.id)
          : [...post.likes, me.id];

        if (!hasLiked) {
          const actor = users.find((u) => u.id === me.id);
          addNotification(`${actor?.fullName || "Someone"} liked a post.`, "like", me.id);
        }

        return { ...post, likes };
      })
    );
  };

  const addComment = (postId) => {
    if (!me) return;
    const content = (commentDrafts[postId] || "").trim();
    if (!content) return;

    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        return {
          ...post,
          comments: [
            ...post.comments,
            {
              id: nextId("c"),
              authorId: me.id,
              content,
              createdAt: new Date().toISOString()
            }
          ]
        };
      })
    );

    addNotification("New comment on a post.", "comment", me.id);
    setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
  };

  const sendMessage = () => {
    if (!me || !activeThread || !draftMessage.trim()) return;

    setThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== activeThread.id) return thread;
        return {
          ...thread,
          messages: [
            ...thread.messages,
            {
              id: nextId("m"),
              senderId: me.id,
              text: draftMessage.trim(),
              createdAt: new Date().toISOString()
            }
          ]
        };
      })
    );

    addNotification("New direct message sent.", "message", me.id);
    setDraftMessage("");
  };

  const startThread = (contactId) => {
    if (!me) return;
    const found = threads.find(
      (t) => t.participants.includes(me.id) && t.participants.includes(contactId)
    );
    if (found) {
      setSelectedThreadId(found.id);
      setActiveTab("Messages");
      return;
    }

    const thread = {
      id: nextId("t"),
      participants: [me.id, contactId],
      messages: []
    };
    setThreads((prev) => [thread, ...prev]);
    setSelectedThreadId(thread.id);
    setActiveTab("Messages");
  };

  const markAllRead = () => {
    if (!me) return;
    setNotifications((prev) =>
      prev.map((n) => (n.userId === me.id ? { ...n, read: true } : n))
    );
  };

  const saveProfile = () => {
    if (!me) return;
    const next = bioDraft.trim() || "No bio yet.";
    setUsers((prev) => prev.map((u) => (u.id === me.id ? { ...u, bio: next } : u)));
  };

  const myNotifications = notifications.filter((n) => n.userId === me?.id);
  const unreadCount = myNotifications.filter((n) => !n.read).length;

  return (
    <div className="app-shell">
      <AppHeader me={me} onSignOut={() => setSessionUserId("")} />

      {!me ? (
        <AuthPanel
          users={users}
          newUsername={newUsername}
          setNewUsername={setNewUsername}
          onLogin={login}
          onRegister={register}
        />
      ) : (
        <>
          <TabNav activeTab={activeTab} onChange={setActiveTab} unreadCount={unreadCount} />

          {activeTab === "Feed" ? (
            <FeedPanel
              me={me}
              users={users}
              posts={posts}
              draftPost={draftPost}
              setDraftPost={setDraftPost}
              onCreatePost={createPost}
              onToggleLike={toggleLike}
              commentDrafts={commentDrafts}
              setCommentDrafts={setCommentDrafts}
              onAddComment={addComment}
              fmt={fmt}
            />
          ) : null}

          {activeTab === "Messages" ? (
            <MessagesPanel
              me={me}
              users={users}
              threads={threads}
              contacts={contacts}
              selectedThreadId={selectedThreadId}
              setSelectedThreadId={setSelectedThreadId}
              activeThread={activeThread}
              draftMessage={draftMessage}
              setDraftMessage={setDraftMessage}
              onStartThread={startThread}
              onSendMessage={sendMessage}
            />
          ) : null}

          {activeTab === "Notifications" ? (
            <NotificationsPanel
              notifications={myNotifications}
              onMarkAllRead={markAllRead}
              fmt={fmt}
            />
          ) : null}

          {activeTab === "Profile" ? (
            <ProfilePanel
              me={me}
              bioDraft={bioDraft}
              setBioDraft={setBioDraft}
              onSaveProfile={saveProfile}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
