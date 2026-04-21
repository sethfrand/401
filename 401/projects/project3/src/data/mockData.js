export const mockUsers = [
  {
    id: "u1",
    username: "seth",
    fullName: "Seth Frandsen",
    bio: "Runner, student, and builder.",
    avatar: "SF"
  },
  {
    id: "u2",
    username: "maya",
    fullName: "Maya Chen",
    bio: "Designing calm interfaces and chaotic playlists.",
    avatar: "MC"
  },
  {
    id: "u3",
    username: "jordan",
    fullName: "Jordan Brooks",
    bio: "Coffee first. Code second.",
    avatar: "JB"
  }
];

export const mockPosts = [
  {
    id: "p1",
    authorId: "u2",
    content: "Shipped a new onboarding flow today. Small wins add up.",
    createdAt: "2026-03-05T14:10:00.000Z",
    likes: ["u1"],
    comments: [
      {
        id: "c1",
        authorId: "u1",
        content: "Love this. Nice work!",
        createdAt: "2026-03-05T14:32:00.000Z"
      }
    ]
  },
  {
    id: "p2",
    authorId: "u3",
    content: "Prototype day. What feature should we test first?",
    createdAt: "2026-03-06T08:05:00.000Z",
    likes: [],
    comments: []
  }
];

export const mockThreads = [
  {
    id: "t1",
    participants: ["u1", "u2"],
    messages: [
      {
        id: "m1",
        senderId: "u2",
        text: "Want feedback on the new profile card?",
        createdAt: "2026-03-06T07:50:00.000Z"
      },
      {
        id: "m2",
        senderId: "u1",
        text: "Yes, send it over.",
        createdAt: "2026-03-06T07:54:00.000Z"
      }
    ]
  },
  {
    id: "t2",
    participants: ["u1", "u3"],
    messages: [
      {
        id: "m3",
        senderId: "u3",
        text: "Feed ranking ideas later today?",
        createdAt: "2026-03-06T09:15:00.000Z"
      }
    ]
  }
];

export const mockNotifications = [
  {
    id: "n1",
    userId: "u1",
    type: "like",
    actorId: "u2",
    message: "Maya liked your comment.",
    createdAt: "2026-03-06T08:45:00.000Z",
    read: false
  },
  {
    id: "n2",
    userId: "u1",
    type: "message",
    actorId: "u3",
    message: "Jordan sent you a new message.",
    createdAt: "2026-03-06T09:16:00.000Z",
    read: false
  }
];
