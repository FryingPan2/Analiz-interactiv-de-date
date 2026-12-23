
import { DataTypes } from 'sequelize';
import { sequelize } from '../db.js';

const SavedAnalysis = sequelize.define(
  'SavedAnalysis',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    name: {
      type: DataTypes.STRING(120),
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [2, 120],
      },
    },

    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    configuration: {
      type: DataTypes.JSON,
      allowNull: false,
    },

    results: {
      type: DataTypes.JSON,
      allowNull: true,
    },

    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE',
    },

    datasetId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'datasets',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE',
    },
  },
  {
    tableName: 'saved_analyses',
    timestamps: true,
    indexes: [
      // Business invariant: a user cannot have two analyses with one name.
      // Enforced by the database, not only by the API.
      {
        name: 'uniq_saved_analyses_owner_name',
        unique: true,
        fields: ['createdBy', 'name'],
      },
      {
        fields: ['createdBy'],
      },
      {
        fields: ['datasetId'],
      },
    ],
  }
);

export default SavedAnalysis;
